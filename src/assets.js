// 素材全部打进脚本里；这里解码成贴图，并汇报进度。
import * as THREE from 'three';
import groom from '../assets/groom.webp';
import powder from '../assets/powder.webp';
import drift from '../assets/drift.webp';
import noise from '../assets/noise.png';
import mount from '../assets/mount_nrm.webp';
import mountH from '../assets/mount_h.bin';
import farCol from '../assets/tree_far_col.webp';
import farNrm from '../assets/tree_far_nrm.webp';
import brCol from '../assets/branch_col.webp';
import brNrm from '../assets/branch_nrm.webp';
import layout from '../assets/tree_layout.json';
import skierB from '../assets/skier.bin';
import propsB from '../assets/props.bin';
import propsJ from '../assets/props.json';
import rockB from '../assets/rock.bin';
import rockJ from '../assets/rock.json';
import rock from '../assets/rock_col.webp';
import skierJ from '../assets/skier.json';

const LIST = { groom: [groom, 0, 1], powder: [powder, 0, 1], drift: [drift, 0, 1], noise: [noise, 0, 1], mount: [mount, 0, 0], farCol: [farCol, 1, 0], farNrm: [farNrm, 0, 0], brCol: [brCol, 1, 0], brNrm: [brNrm, 0, 0], rock: [rock, 1, 0] };

export async function loadAssets(renderer, onStep) {
  const tex = {}, keys = Object.keys(LIST); let done = 0;
  await Promise.all(keys.map(async (k) => {
    const [bytes, srgb, rep] = LIST[k];
    const type = bytes[0] === 0x89 ? 'image/png' : 'image/webp';
    const img = await createImageBitmap(new Blob([bytes], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(img); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = Math.min(k === 'groom' ? 8 : k === 'powder' ? 6 : 4, renderer.capabilities.getMaxAnisotropy());
    t.wrapS = t.wrapT = rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true; t.onUpdate = () => { img.close?.(); t.onUpdate = null; }; tex[k] = t; onStep?.(++done / keys.length);
  }));
  return { tex, layout, mountH, skierB, skierJ, rockB, rockJ, propsB, propsJ };
}
