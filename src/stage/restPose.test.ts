import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { captureRest, restoreRest } from './restPose';

function scene() {
  const root = new THREE.Group();
  const a = new THREE.Object3D();
  const b = new THREE.Object3D();
  const c = new THREE.Object3D();
  const light = new THREE.PointLight();
  a.position.set(1, 2, 3);
  root.add(a, b, c, light);
  return { root, a, b, c, light };
}

describe('restPose', () => {
  it('puts poses, visibility and matrix flags back', () => {
    const { root, a } = scene();
    const rest = captureRest(root);
    a.position.set(9, 9, 9);
    a.quaternion.setFromEuler(new THREE.Euler(1, 1, 1));
    a.scale.setScalar(4);
    a.visible = false;
    a.matrixAutoUpdate = false;
    restoreRest(rest);
    expect(a.position.toArray()).toEqual([1, 2, 3]);
    expect(a.quaternion.w).toBe(1);
    expect(a.scale.x).toBe(1);
    expect(a.visible).toBe(true);
    expect(a.matrixAutoUpdate).toBe(true);
    expect(a.matrix.elements[12]).toBe(1);
  });

  it('moves reparented nodes home, in their original order, and leaves lights alone', () => {
    const { root, a, b, c, light } = scene();
    const rest = captureRest(root);
    b.removeFromParent();
    a.add(b);
    light.visible = false;
    restoreRest(rest);
    expect(b.parent).toBe(root);
    expect(root.children).toEqual([a, b, c, light]);
    expect(light.visible).toBe(false);
  });

  it('never touches the root: it stays in the scene it was added to after the capture', () => {
    const { root, a, b, c, light } = scene();
    const rest = captureRest(root);
    const stage = new THREE.Scene();
    stage.add(root);
    root.position.set(5, 5, 5);
    root.visible = false;
    b.removeFromParent();
    a.add(b);
    b.position.set(7, 7, 7);
    restoreRest(rest);
    expect(root.parent).toBe(stage);
    expect(root.position.toArray()).toEqual([5, 5, 5]);
    expect(root.visible).toBe(false);
    expect(b.parent).toBe(root);
    expect(b.position.toArray()).toEqual([0, 0, 0]);
    expect(root.children).toEqual([a, b, c, light]);
  });
});
