import { Image, loadImageSource, type ImageBytesSource } from "@tarve/core";
import { photoUrl } from "./photo-catalog";
import { hs80, hs80v2, mchoseK7, viper } from "../devices/catalog";
import headsetPhoto from "./assets/hs80-max.webp" with { type: "file" };
import headsetV2Photo from "./assets/hs80-v2-max.webp" with { type: "file" };
import mousePhoto from "./assets/viper-v3-pro.webp" with { type: "file" };
import k7Photo from "./assets/mchose-k7-ultra.webp" with { type: "file" };

const photos: Record<string, string> = {
  [hs80.id]: headsetPhoto, [hs80v2.id]: headsetV2Photo, [viper.id]: mousePhoto, [mchoseK7.id]: k7Photo,
};

const loaded = new Map<string, ImageBytesSource | null>();

export function requestPhoto(name: string, redraw: () => void) {
  const url = photoUrl(name);
  if (!url || loaded.has(name)) return;
  loaded.set(name, null);
  void loadImageSource(url, { maxBytes: 4 * 1024 * 1024 }).then(source => {
    loaded.set(name, source);
    redraw();
  }).catch(() => { /* Keep the real device readings when offline. */ });
}

export function productPhoto(id: string, name: string) {
  return photos[id] ?? loaded.get(name);
}

export function DeviceArt({ id, name, width, height }: {
  id: string; name: string; width: number; height: number;
}) {
  const src = productPhoto(id, name);
  return src ? <Image id={`device-image-${id}`} src={src} fit="contain" style={{ width, height, shrink: 0 }} /> : null;
}
