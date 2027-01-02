import { LocalizedLink } from "@/components/LocalizedLink";
import { kiAltSuffix } from "@/lib/kiAlt";
import { formatEuro, type Lang, type OfficeProduct } from "@/lib/bueroCatering";
import OfficeImage from "./OfficeImage";

interface ProductCardProps {
  product: OfficeProduct;
  language: Lang;
}

/** Produktkarte: Foto aus den Shop-Daten, Preis-Badge, Portionsangabe und Link in den Shop. */
const ProductCard = ({ product, language }: ProductCardProps) => {
  const de = language === "de";
  // Fingerfood und Desserts sind Einzelportionen („pro Person“), Platten und Ofengerichte gelten für 6–8 Personen
  const perPortion = product.kind === "fingerfood" || product.kind === "dessert";
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card/90 shadow-sm transition-shadow hover:shadow-lg motion-reduce:transition-none">
      <div className="relative aspect-square overflow-hidden bg-muted">
        <OfficeImage
          image={product.image}
          alt={`${product.name} – ${de ? "STORIA Catering München" : "STORIA catering Munich"} ${kiAltSuffix(language)}`}
          sizes="(min-width: 1024px) 22vw, (min-width: 640px) 45vw, 46vw"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none motion-reduce:transition-none"
        />
        <span className="absolute left-2 top-2 z-10 rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground shadow-md">
          {formatEuro(product.price, language)}
          {perPortion && <span className="font-normal">{de ? " je Portion" : " per portion"}</span>}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-3 md:p-4">
        <h4 className="mb-1 line-clamp-2 font-serif text-base font-medium leading-snug md:text-lg">{product.name}</h4>
        {product.serving && <p className="text-xs text-muted-foreground md:text-sm">{product.serving}</p>}
        {product.minOrder && (
          <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-primary/80 md:text-xs">{product.minOrder}</p>
        )}
        <div className="mt-auto pt-3">
          <LocalizedLink
            to={product.shopRoute}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-primary/30 px-3 text-sm font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground motion-reduce:transition-none"
          >
            {de ? "Jetzt bestellen" : "Order now"}
          </LocalizedLink>
        </div>
      </div>
    </article>
  );
};

export default ProductCard;
