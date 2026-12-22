"""Source mocap selection shared by registration and KAN conversion."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

# Each output ID may have multiple independently recorded performances.
FIRST = [
    ('IDLE','static','m_idle_neutral_01',True), ('IDLE','static','f_idle_neutral_04',True),
    ('WALK','xy','m_walk_neutral_01',True), ('WALK','xy','f_walk_neutral_02',True),
    ('RUN','xy','m_run_neutral_01',True),
    ('TALK','static','m_gestic_talk_neutral_01',True), ('TALK','static','f_gestic_talk_relaxed_01',True),
    ('LISTEN','static','m_gestic_listen_neutral_01',True), ('LISTEN','static','f_gestic_listen_relaxed_01',True),
    ('PHONE','xyz','m_cell_phone_talk_02',True), ('SIT','static','m_sit_chair_idle_neutral_01',True),
]
EXTRA = [
    ('SPRINT','xy','m_run_fast_02',True),
    ('TURN_LEFT','xyz','m_turn_left_60_to_walk',False),
    ('TURN_RIGHT','xyz','m_turn_right_60_to_walk',False),
    ('START','xy','m_walk_start',False),('STOP','xy','m_walk_stop',False),
    ('SIT_TALK','static','f_sit_chair_gestic_shrug_01',True),
    ('WORK','static','m_work_mid',True),
    ('LOOK_AROUND','static','m_idle_look_around_02',True),
    ('LOOK_AROUND','static','f_idle_look_around_03',True),
    ('ANGRY','xyz','m_gestic_talk_angry_01',False),
    ('WAVE','static','m_wave_01',False),('DRINK','static','f_drink_drinking',False),
]
RECOVERY = [('GET_UP_FRONT','xy','m_crouch_out',False)]
ROOT='Assets/Animations'


def remote(folder,name):
    return f'{ROOT}/all_animations_max_motextr_{folder}/{name}.max.fbx'


def local(folder, name):
    return Path('sources/rocketbox/motion')/folder/(name+'.max.fbx')


def stage(selection):
    tree=json.loads(Path('work/rocketbox/tree.json').read_text())
    index={entry['path']:entry for entry in tree['tree']}
    rev=tree['sha']
    def fetch(item):
        _,folder,name,_=item
        path=remote(folder,name)
        f=local(folder,name)
        meta=index[path]
        if not f.exists():
            f.parent.mkdir(parents=True,exist_ok=True)
            with urlopen(f'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/{rev}/{path}',timeout=40) as response:
                f.write_bytes(response.read(meta['size']+1))
        data=f.read_bytes()
        blob=f'blob {len(data)}\0'.encode()+data
        if len(data)!=meta['size'] or hashlib.sha1(blob).hexdigest()!=meta['sha']:
            raise ValueError(f'mocap source digest mismatch: {f}')
        return f'| {f} | https://github.com/microsoft/Microsoft-Rocketbox/blob/{rev}/{path} | Microsoft | MIT | 2026-12-22 |'
    with ThreadPoolExecutor(max_workers=2) as pool:
        for line in pool.map(fetch,selection):
            print(line,flush=True)


if __name__=='__main__':
    import sys
    stage(RECOVERY if 'recovery' in sys.argv[1:] else EXTRA if 'extra' in sys.argv[1:] else FIRST)
