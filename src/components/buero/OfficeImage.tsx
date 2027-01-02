import { KiBadge } from "@/components/KiBadge";
import type { ImageSet } from "@/lib/bueroCatering";

interface OfficeImageProps {
  image: ImageSet;
  alt: string;
  /** Wert für das `sizes`-Attribut (Breite im Layout). */
  sizes: string;
  className?: string;
  /** Hero-Bild: sofort laden; sonst `loading="lazy"`. */
  priority?: boolean;
  /** KI-Hinweis (Inhaber-Entscheidung 22.11.2026): für alle Shop-/Produkt-/Eventfotos außer dem Lieferwagen-Foto. */
  ki?: boolean;
}

/** WebP mit srcSet (kleine Variante + Original), width/height gegen Layout-Sprünge. */
const OfficeImage = ({ image, alt, sizes, className = "", priority = false, ki = true }: OfficeImageProps) => (
  <>
    <img
      src={image.src}
      srcSet={`${image.small.src} ${image.small.width}w, ${image.src} ${image.width}w`}
      sizes={sizes}
      alt={alt}
      width={image.width}
      height={image.height}
      className={className}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
    />
    {ki && <KiBadge corner="br" />}
  </>
);

export default OfficeImage;
