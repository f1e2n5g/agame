import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedModel {
  // The original (pristine) scene + the shared, stateless animation clips.
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

// One in-flight/cached promise per URL so the GLB is fetched & parsed only once,
// even when many characters (local + remote players) request it.
const cache = new Map<string, Promise<LoadedModel>>();

export function loadModel(url: string): Promise<LoadedModel> {
  let pending = cache.get(url);
  if (!pending) {
    const loader = new GLTFLoader();
    pending = loader.loadAsync(url).then((gltf) => {
      const scene = gltf.scene as THREE.Group;
      // Skinned meshes should cast shadows; the gradient-atlas material is cheap.
      scene.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          node.castShadow = true;
          node.receiveShadow = false;
        }
      });
      return { scene, animations: gltf.animations };
    });
    cache.set(url, pending);
  }
  return pending;
}

// Deep-clone a skinned instance: independent skeleton/mixer, shared geometry & clips.
// Used for every character so the cached original stays pristine.
export function cloneModel(model: LoadedModel): THREE.Group {
  return cloneSkeleton(model.scene) as THREE.Group;
}
