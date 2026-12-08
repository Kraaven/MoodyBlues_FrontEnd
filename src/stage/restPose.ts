import * as THREE from 'three';

interface NodeRest {
  parent: THREE.Object3D | null;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
  visible: boolean;
  matrixAutoUpdate: boolean;
  frustumCulled: boolean;
}

/** Every node of a scene as it was when captured: where it hangs, its local pose and its visibility. */
export interface RestPose {
  nodes: Map<THREE.Object3D, NodeRest>;
  /** Each parent's children in their original order. */
  children: Map<THREE.Object3D, THREE.Object3D[]>;
}

/** Records the rest state of `root` and everything under it (a replay changes poses, visibility, parents and matrix flags). */
export function captureRest(root: THREE.Object3D): RestPose {
  const nodes = new Map<THREE.Object3D, NodeRest>();
  const children = new Map<THREE.Object3D, THREE.Object3D[]>();
  root.traverse((node) => {
    nodes.set(node, {
      parent: node.parent,
      position: node.position.clone(),
      quaternion: node.quaternion.clone(),
      scale: node.scale.clone(),
      visible: node.visible,
      matrixAutoUpdate: node.matrixAutoUpdate,
      frustumCulled: node.frustumCulled,
    });
    children.set(node, [...node.children]);
  });
  return { nodes, children };
}

/**
 * Puts every node back as captured. Lights keep their visibility: whether a light is on is a display
 * setting (scene lights, the look), applied by the Stage, not part of the scene's rest state.
 */
export function restoreRest(rest: RestPose): void {
  const moved = new Set<THREE.Object3D>();
  for (const [node, saved] of rest.nodes) {
    if (node.parent !== saved.parent) {
      node.removeFromParent();
      saved.parent?.add(node);
      if (saved.parent) moved.add(saved.parent);
    }
    node.position.copy(saved.position);
    node.quaternion.copy(saved.quaternion);
    node.scale.copy(saved.scale);
    if (!(node as THREE.Light).isLight) node.visible = saved.visible;
    node.frustumCulled = saved.frustumCulled;
    node.matrixAutoUpdate = saved.matrixAutoUpdate;
    node.updateMatrix();
  }
  // A node that came back is last among its siblings: put them in their original order.
  for (const parent of moved) {
    const order = rest.children.get(parent);
    if (!order) continue;
    const rank = new Map(order.map((child, i) => [child, i]));
    parent.children.sort((a, b) => (rank.get(a) ?? order.length) - (rank.get(b) ?? order.length));
  }
}
