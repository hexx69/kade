//! Rapier wrapper and the collision group scheme.
//!
//! Era handling lives entirely in groups, so a switch never touches the static colliders:
//!   static  : memberships = era bits (STATIC_P / STATIC_F), filter = everything
//!   props   : memberships = PROP_<era>, filter = static(era) | prop(era) | any ragdoll
//!   ragdoll : memberships = RAG<slot>, filter = static(era) | prop(era)   (no ragdoll/ragdoll or self collision)
//!   queries : memberships = G_QUERY, filter = what the caller wants to see
//! Every collider's filter contains G_QUERY, because a query only matches when both sides accept each other.
use crate::util::*;
use rapier3d::parry::query::{DefaultQueryDispatcher, ShapeCastOptions};
use rapier3d::prelude::*;

pub const G_STATIC_P: u32 = 1 << 0;
pub const G_STATIC_F: u32 = 1 << 1;
pub const G_PROP_P: u32 = 1 << 2;
pub const G_PROP_F: u32 = 1 << 3;
pub const G_RAG0: u32 = 1 << 8;
pub const G_RAG_ALL: u32 = 0xFF << 8;
pub const G_QUERY: u32 = 1 << 20;

#[inline]
fn grp(bits: u32) -> Group {
    Group::from_bits_truncate(bits)
}
#[inline]
pub fn static_bit(era: u32) -> u32 {
    (if era & 1 != 0 { G_STATIC_P } else { 0 }) | (if era & 2 != 0 { G_STATIC_F } else { 0 })
}
#[inline]
pub fn prop_bit(era: u32) -> u32 {
    (if era & 1 != 0 { G_PROP_P } else { 0 }) | (if era & 2 != 0 { G_PROP_F } else { 0 })
}
pub fn static_groups(era: u32) -> InteractionGroups {
    InteractionGroups::new(grp(static_bit(era)), Group::ALL, InteractionTestMode::And)
}
pub fn prop_groups(era: u32) -> InteractionGroups {
    InteractionGroups::new(
        grp(prop_bit(era)),
        grp(static_bit(era) | prop_bit(era) | G_RAG_ALL | G_QUERY),
        InteractionTestMode::And,
    )
}
pub fn rag_groups(slot: usize, era: u32) -> InteractionGroups {
    InteractionGroups::new(
        grp(G_RAG0 << slot),
        grp(static_bit(era) | prop_bit(era) | G_QUERY),
        InteractionTestMode::And,
    )
}
pub fn query_groups(filter_bits: u32) -> InteractionGroups {
    InteractionGroups::new(grp(G_QUERY), grp(filter_bits), InteractionTestMode::And)
}

pub struct Phys {
    pub pipeline: PhysicsPipeline,
    pub params: IntegrationParameters,
    pub islands: IslandManager,
    pub broad: BroadPhaseBvh,
    pub narrow: NarrowPhase,
    pub bodies: RigidBodySet,
    pub colliders: ColliderSet,
    pub joints: ImpulseJointSet,
    pub mb: MultibodyJointSet,
    pub soft: SoftBodySet,
    pub ccd: CCDSolver,
}

impl Phys {
    pub fn new() -> Phys {
        let mut params = IntegrationParameters::default();
        params.num_solver_iterations = 6;
        Phys {
            pipeline: PhysicsPipeline::new(),
            params,
            islands: IslandManager::new(),
            broad: BroadPhaseBvh::new(),
            narrow: NarrowPhase::new(),
            bodies: RigidBodySet::new(),
            colliders: ColliderSet::new(),
            joints: ImpulseJointSet::new(),
            mb: MultibodyJointSet::new(),
            soft: SoftBodySet::new(),
            ccd: CCDSolver::new(),
        }
    }

    pub fn step(&mut self, dt: f32) {
        self.params.dt = dt;
        self.pipeline.step(
            V3::new(0.0, -G, 0.0),
            &self.params,
            &mut self.islands,
            &mut self.broad,
            &mut self.narrow,
            &mut self.bodies,
            &mut self.colliders,
            &mut self.joints,
            &mut self.mb,
            &mut self.soft,
            &mut self.ccd,
            &(),
            &(),
        );
    }

    #[inline]
    pub fn qp<'a>(&'a self, filter: QueryFilter<'a>) -> QueryPipeline<'a> {
        self.broad.as_query_pipeline(&DefaultQueryDispatcher, &self.bodies, &self.colliders, filter)
    }

    /// Nearest hit along a ray (world, only colliders the groups let through). Returns distance and the collider.
    pub fn ray(&self, origin: V3, dir: V3, max: f32, groups: InteractionGroups) -> Option<(f32, ColliderHandle, V3)> {
        let qp = self.qp(QueryFilter::default().groups(groups).exclude_sensors());
        let ray = Ray::new(origin, dir);
        qp.cast_ray_and_get_normal(&ray, max, true).map(|(h, hit)| (hit.time_of_impact, h, hit.normal))
    }

    /// Distance a (cached) ball shape can travel from `origin` along unit `dir` before touching something (up to `max`).
    pub fn sweep_ball(&self, origin: V3, dir: V3, ball: &dyn Shape, max: f32, groups: InteractionGroups) -> f32 {
        let qp = self.qp(QueryFilter::default().groups(groups).exclude_sensors());
        let opts = ShapeCastOptions {
            max_time_of_impact: max,
            target_distance: 0.0,
            stop_at_penetration: true,
            compute_impact_geometry_on_penetration: false,
        };
        match qp.cast_shape(&Pose::from_translation(origin), dir, ball, opts) {
            Some((_, hit)) => hit.time_of_impact.min(max),
            None => max,
        }
    }

    /// True when `shape` placed at `pose` overlaps any collider the groups let through.
    pub fn overlaps(&self, pose: Pose, shape: &dyn Shape, groups: InteractionGroups) -> bool {
        let qp = self.qp(QueryFilter::default().groups(groups).exclude_sensors());
        let hit = qp.intersect_shape(pose, shape).next().is_some();
        hit
    }

    /// Height of the highest static surface below `from`, searching `max` downwards.
    pub fn ground_below(&self, from: V3, max: f32, groups: InteractionGroups) -> Option<f32> {
        self.ray(from, -V3::Y, max, groups).map(|(t, _, _)| from.y - t)
    }
}
