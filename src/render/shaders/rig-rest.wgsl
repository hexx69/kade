struct RestBone { pos: vec3f, scale: vec3f }
fn restBone(b: u32) -> RestBone {
  // Match the standing Dims(1.75, 1.0) and the rig's part-centre convention.
  let h = 1.75;
  let f = h*.045; let ll=h*.245; let ul=h*.235;
  let hip = f+ll+ul; let pelvis = hip+h*.03;
  let chest = pelvis+h*.045; let neck = chest+h*.27;
  let shoulder = neck-h*.05; let elbow = shoulder-h*.17;
  let wrist = elbow-h*.15;
  let ax = h*(.245*.5+.0285*.35); let hx=h*.215*.27;
  let left = b==BONE_UARM_L || b==BONE_LARM_L || b==BONE_HAND_L || b==BONE_ULEG_L || b==BONE_LLEG_L || b==BONE_FOOT_L;
  let side = select(1.0,-1.0,left);
  switch b {
    case BONE_PELVIS: { return RestBone(vec3f(0,pelvis,0), h*vec3f(.215,.10,.115)); }
    case BONE_TORSO: { return RestBone(vec3f(0,chest+h*.135,0), h*vec3f(.245,.27,.13)); }
    case BONE_HEAD: { return RestBone(vec3f(0,neck+h*(.02+.0625),0), h*vec3f(.095,.125,.115)); }
    case BONE_UARM_L,BONE_UARM_R: { return RestBone(vec3f(side*ax,shoulder-h*.085,0),h*vec3f(.0285*4,.17+.0285,.0285*4)); }
    case BONE_LARM_L,BONE_LARM_R: { return RestBone(vec3f(side*ax,elbow-h*.075,0),h*vec3f(.0235*4,.15+.0235,.0235*4)); }
    case BONE_HAND_L,BONE_HAND_R: { return RestBone(vec3f(side*ax,wrist-h*.035,0),h*vec3f(.034,.07,.075)); }
    case BONE_ULEG_L,BONE_ULEG_R: { return RestBone(vec3f(side*hx,hip-ul*.5,0),h*vec3f(.0425*4,.235+.0425,.0425*4)); }
    case BONE_LLEG_L,BONE_LLEG_R: { return RestBone(vec3f(side*hx,f+ll*.5,0),h*vec3f(.0315*4,.245+.0315,.0315*4)); }
    default: { return RestBone(vec3f(side*hx,f*.5,-h*.15*.25),h*vec3f(.055,.045,.15)); }
  }
}

