function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Loads an image from a "data:" address. Throws an error if it is unusable. */
export async function decodeImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('image without size');
  return image;
}

/** Loads an image file without uploading it anywhere. Throws an error if it is unusable. */
export const loadImage = async (file: File) => decodeImage(await readAsDataUrl(file));
