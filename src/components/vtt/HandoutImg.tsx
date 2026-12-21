"use client";

import { useHandoutImage } from "@/src/lib/handoutImage";

type Props = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & { src: string | null | undefined };

/** Imagem de arquivo da mesa: resolve o link assinado do bucket privado antes de mostrar. */
export default function HandoutImg({ src, alt = "", ...rest }: Props) {
  const url = useHandoutImage(src);
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} {...rest} />;
}
