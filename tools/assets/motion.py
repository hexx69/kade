"""Convert registered Rocketbox performances to the contract-v4 KAN1 stream."""
import json
import math
from pathlib import Path
import re
import struct
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

from convert import BONE, CONTRACT, registered
from motion_sources import EXTRA, FIRST, local
from pack import require
from rest import FOOT, HIP, HX, KNEE, PELVIS

FPS=30
BASIS=Matrix(((-1,0,0),(0,0,1),(0,1,0)))
AXES=BASIS.to_quaternion()
DOWN=Vector((0,-1,0))
FORWARD=Vector((0,0,-1))
BONE_NAMES=[name for name,i in sorted(BONE.items(),key=lambda item:item[1]) if name!='COUNT']
BY_ID={value:name for name,value in CONTRACT['CLIP'].items() if name!='COUNT'}
HEAD=struct.Struct('<II fI fIII')
FRAME=struct.Struct('<'+'f'*CONTRACT['CLIP_FRAME_WORDS'])
require(HEAD.size==CONTRACT['CLIP_HEADER_WORDS']*4 and FRAME.size==(3+len(BONE_NAMES)*4)*4,
        'animation binary does not match the shared contract')


def bone_label(name):
    return re.sub(r'^Bip0*1\s+','',name,flags=re.I)


def basis_from(hips,neck,left,right):
    up=(neck-hips).normalized()
    side=right-left
    right=(side-up*side.dot(up)).normalized()
    back=right.cross(up).normalized()
    return Matrix((right,up,back)).transposed().to_quaternion()



def sitting_contact(offset, rotations):
    """Keep the observed feet at floor height with hips at a 46 cm seat."""
    upper=HIP-KNEE
    lower=KNEE-FOOT
    seated=Vector((offset.x,offset.y*.18-.425,offset.z))
    old_root=Vector((offset.x,PELVIS+offset.y,offset.z))
    new_root=Vector((seated.x,PELVIS+seated.y,seated.z))
    pose=rotations.copy()
    for side,sign in (('L',-1),('R',1)):
        thigh,shin=f'ULEG_{side}',f'LLEG_{side}'
        relative=rotations['PELVIS']@Vector((sign*HX,HIP-PELVIS,0))
        old_hip=old_root+relative
        new_hip=new_root+relative
        first=rotations[thigh]@DOWN
        second=rotations[shin]@DOWN
        old_knee=old_hip+first*upper
        ankle=old_knee+second*lower
        ankle.y=FOOT
        route=ankle-new_hip
        span=max(.05,min(upper+lower-.008,route.length))
        along=route.normalized()
        bend=old_knee-old_hip
        bend-=along*along.dot(bend)
        if bend.length<.001:
            bend=FORWARD-along*along.dot(FORWARD)
        bend.normalize()
        t=(upper**2-lower**2+span**2)/(2*span)
        knee=new_hip+along*t+bend*math.sqrt(max(0,upper**2-t**2))
        new_first=(knee-new_hip).normalized()
        new_second=(new_hip+along*span-knee).normalized()
        pose[thigh]=(first.rotation_difference(new_first)@rotations[thigh]).normalized()
        pose[shin]=(second.rotation_difference(new_second)@rotations[shin]).normalized()
    return seated,pose

def clip(clip_name, folder, source_name, cycle):
    src=local(folder,source_name)
    registered(str(src))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.fps=FPS
    scene.render.fps_base=1
    bpy.ops.import_scene.fbx(filepath=str(src.resolve()),use_image_search=False,use_anim=True,
                             anim_offset=0)
    rigs=[o for o in scene.objects if o.type=='ARMATURE' and o.animation_data]
    require(rigs, f'motion has no imported armature: {src}')
    rig=max(rigs,key=lambda obj:len(obj.pose.bones))
    bones={bone_label(b.name):b for b in rig.pose.bones}
    bind={name:BASIS@(rig.matrix_world@b.bone.head_local) for name,b in bones.items()}
    labels={'PELVIS':'Pelvis','TORSO':'Spine2','HEAD':'Head'}
    ends={}
    for side in ('L','R'):
        for part,src_name,endpoint in [('UARM','UpperArm','Forearm'),('LARM','Forearm','Hand'),
                                       ('HAND','Hand','Finger2'),('ULEG','Thigh','Calf'),
                                       ('LLEG','Calf','Foot'),('FOOT','Foot','Toe0')]:
            key=f'{part}_{side}'
            labels[key]=f'{side} {src_name}'
            ends[key]=f'{side} {endpoint}'
    for label in (*labels.values(),*ends.values(),'Neck'):
        require(label in bones, f'clip skeleton has no {label}: {src}')
    start,end=rig.animation_data.action.frame_range
    require(end-start>=2 and end-start<=3600, f'unexpected sample range {start}..{end}')
    sample_count=math.floor(end-start)
    frames=[]
    past={}
    heading=None
    for step in range(sample_count+1):
        frame=start+step
        scene.frame_set(math.floor(frame),subframe=frame%1)
        world=rig.matrix_world
        positions={key:BASIS@(world @ b.head) for key,b in bones.items()}
        rotations={}
        hips=positions['Pelvis']
        neck=positions['Neck']
        torso=basis_from(hips,neck,positions['L UpperArm'],positions['R UpperArm'])
        hips_rotation=basis_from(hips,hips+Vector((0,1,0)),
                                 positions['L Thigh'],positions['R Thigh'])
        if heading is None:
            direction=torso@FORWARD
            direction.y=0
            heading=direction.rotation_difference(FORWARD)
        for key, label in labels.items():
            b=bones[label]
            rest=(world@b.bone.matrix_local).to_quaternion()
            posed=(world@b.matrix).to_quaternion()
            delta=AXES@posed@rest.inverted()@AXES.inverted()
            if key=='PELVIS':
                # Keep the captured tilt but construct anatomical heading from the hips.
                bind_rot=basis_from(bind['Pelvis'],bind['Pelvis']+Vector((0,1,0)),
                                    bind['L Thigh'],bind['R Thigh'])
                relative_heading=hips_rotation@bind_rot.inverted()
                q=relative_heading @ delta
                # The world-space delta already includes yaw. Preserve it only once.
                wanted=hips_rotation@FORWARD
                have=q@FORWARD
                wanted.y=have.y=0
                if wanted.length>1e-5 and have.length>1e-5:
                    q=have.rotation_difference(wanted)@q
            elif key=='TORSO':
                q=torso
            elif key in ends:
                direction=(bind[ends[key]]-bind[label]).normalized()
                if key.startswith('FOOT'):
                    # The foot mesh is authored standing flat and retains the
                    # transport of the local ankle (pitch and roll from the take).
                    q=delta
                else:
                    q=delta @ DOWN.rotation_difference(direction)
            else:
                q=delta
            q=(heading@q).normalized()
            if key in past and q.dot(past[key])<0:
                q=-q
            past[key]=q
            rotations[key]=q
        frames.append((heading@hips,rotations))
    stride=frames[-1][0]-frames[0][0]
    original_height=(bind['Pelvis'].y-(bind['L Toe0'].y+bind['R Toe0'].y)*.5)
    leg_lengths=[(bind[side+' Thigh']-bind[side+' Calf']).length +
                 (bind[side+' Calf']-bind[side+' Foot']).length for side in ('L','R')]
    factor=(HIP-FOOT)/(sum(leg_lengths)*.5)
    baseline=bind['Pelvis'].y
    if clip_name in ('SIT','SIT_TALK'):
        ankle=max(.04,sum(abs(bind[side+' Foot'].y-bind[side+' Toe0'].y) for side in ('L','R'))*.5)
        ground=sum(bind[side+' Toe0'].y for side in ('L','R'))*.5
        baseline=ground+sum(leg_lengths)*.5+ankle
    elif original_height<.55:
        baseline=frames[0][0].y
    metres=math.hypot(stride.x,stride.z)*factor if clip_name in ('WALK','RUN','SPRINT','FLEE') else 0
    if clip_name in ('WALK','RUN') and metres<.08:
        metre_speed=1.5 if clip_name=='WALK' else 3.15
        metres=metre_speed*sample_count/FPS
    output=[]
    start_root=frames[0][0]
    for step,(root,rotations) in enumerate(frames[:-1] if cycle else frames):
        phase=step/sample_count
        residual=(root-start_root-stride*phase)*factor
        offset=Vector((max(-.11,min(.11,residual.x)),(root.y-baseline)*factor,0))
        if cycle and step>=sample_count-5:
            blend=(step-(sample_count-5))/5
            blend=blend*blend*(3-2*blend)
            offset.y=(1-blend)*offset.y+blend*(start_root.y-baseline)*factor
            rotations={name:q.slerp(frames[0][1][name],blend) for name,q in rotations.items()}
        if clip_name in ('SIT','SIT_TALK'):
            offset,rotations=sitting_contact(offset,rotations)
        row=list(offset)
        for key in BONE_NAMES:
            q=rotations[key]
            row.extend((q.x,q.y,q.z,q.w))
        output.append(row)
    print(f'{clip_name:<6} {source_name}: {len(output)} frames at {FPS} Hz, {metres:.3f} m/loop, '
          f'pelvis y {min(row[1] for row in output):.3f}..{max(row[1] for row in output):.3f}',flush=True)
    return CONTRACT['CLIP'][clip_name],FPS,int(cycle),metres,output


def data_file(clips):
    headers=bytearray(b'KAN1'+struct.pack('<I',len(clips)))
    data=bytearray()
    start=2+len(clips)*CONTRACT['CLIP_HEADER_WORDS']
    for clip_id,fps,loops,metres,frames in clips:
        headers.extend(HEAD.pack(clip_id,len(frames),fps,loops,metres,start+len(data)//4,0,0))
        for frame in frames:
            data.extend(FRAME.pack(*frame))
    return bytes(headers+data)


def load(data):
    require(len(data)>=8 and data[:4]==b'KAN1' and len(data)%4==0,'bad KAN header')
    total=struct.unpack_from('<I',data,4)[0]
    require(0<total<=512,'clip count')
    pos=8+total*HEAD.size
    result=[]
    for i in range(total):
        clip_id,count,fps,loops,metres,offset,zero_a,zero_b=HEAD.unpack_from(data,8+i*HEAD.size)
        require(clip_id in BY_ID and 0<count<=3600 and 1<=fps<=240 and 0<=metres<=100 and
                loops in (0,1) and offset*4==pos and zero_a==zero_b==0,'clip header range')
        end=pos+count*FRAME.size
        require(end<=len(data),'clip range')
        frames=list(FRAME.iter_unpack(data[pos:end]))
        for row in frames:
            require(all(math.isfinite(x) for x in row) and max(abs(x) for x in row[:3])<=5,'frame offset')
            for j in range(3,len(row),4):
                norm=sum(x*x for x in row[j:j+4])
                require(.999 < norm < 1.001,'quaternion normalization')
        result.append((clip_id,fps,loops,metres,frames))
        pos=end
    require(pos==len(data),'trailing animation data')
    return result


def build(path, extra=False, recovery=False):
    clips=[clip(*source) for source in FIRST+EXTRA if extra or source in FIRST]
    if recovery:
        from motion_sources import RECOVERY
        from recovery_motion import lean, recovery as get_up
        capture=clip(*RECOVERY[0])
        idle=next(item for item in clips if item[0]==CONTRACT['CLIP']['IDLE'])
        clips.extend([lean(idle),get_up(capture,True),get_up(capture,False)])
    data=data_file(clips)
    load(data)
    path=Path(path)
    temporary=path.with_suffix('.tmp')
    temporary.write_bytes(data)
    temporary.replace(path)
    print(f'validated {path}, {len(clips)} takes, {len(data):,} bytes')


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:]
    build(args[0] if args else 'work/anim.kan','extra' in args[1:],'recovery' in args[1:])
