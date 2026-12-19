import { useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ShoppingBag, Minus, Plus, X } from "lucide-react";

interface ProductCardProps {
  product: {
    id: string;
    name: string;
    price: string | number; // Price string ya number ho sakta hai
    weight?: string;
    imageUrl?: string;
    mrp?: string | number;
    category?: string;
    inStock?: boolean;
  };
  onAddToCart: (product: any) => void;
  quantity: number;
  onIncreaseQuantity: () => void;
  onDecreaseQuantity: () => void;
}

export default function ProductCard({
  product,
  onAddToCart,
  quantity,
  onIncreaseQuantity,
  onDecreaseQuantity,
}: ProductCardProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const priceAsNumber = parseFloat(product.price as string);
  const mrpAsNumber = product.mrp ? parseFloat(product.mrp as string) : null;
  const discountPercentage = mrpAsNumber && mrpAsNumber > priceAsNumber
    ? Math.round(((mrpAsNumber - priceAsNumber) / mrpAsNumber) * 100)
    : 0;

  // Detect basket placeholder image
  const BASKET_PLACEHOLDER = "groceries.png";
  const hasRealImage = !!product.imageUrl && !product.imageUrl.includes(BASKET_PLACEHOLDER);
  const isAvailable = product.inStock !== false && hasRealImage;

  return (
    <Card className="overflow-hidden border border-gray-100 shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:shadow-md transition-all rounded-md flex flex-col h-full bg-white relative">
      {/* Discount Badge */}
      {discountPercentage > 0 && (
        <div className="absolute top-0 left-0 bg-blue-600 text-white text-[9px] font-bold px-1 py-0.5 rounded-br-md z-10">
          {discountPercentage}% OFF
        </div>
      )}

      {/* Image Section - Fixed Square Container with Consistent Image Display */}
      <div
        className={`relative w-full aspect-square bg-white flex items-center justify-center overflow-hidden ${product.imageUrl ? 'cursor-pointer' : ''}`}
        onClick={() => product.imageUrl && setIsModalOpen(true)}
      >
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            className="w-full h-full object-cover"
            loading="lazy"
            style={{
              maxWidth: '100%',
              maxHeight: '100%',
              objectFit: 'cover',
              objectPosition: 'center',
            }}
            onError={(e) => {
              // If image fails to load, hide it and show placeholder
              const target = e.target as HTMLImageElement;
              target.style.display = 'none';
              target.parentElement?.classList.add('image-error');

              // Find the button and force its disabled state visually if it fails
              const container = target.closest('.rounded-md');
              if (container) {
                const btn = container.querySelector('button');
                if (btn && btn.textContent === 'ADD') {
                  btn.disabled = true;
                  btn.textContent = 'SOLD';
                }
              }
            }}
          />
        ) : (
          <ShoppingBag className="h-8 w-8 text-gray-300" />
        )}
        {/* Fallback placeholder when image errors */}
        <div className="image-error-placeholder absolute inset-0 bg-gray-100 flex items-center justify-center hidden">
          <ShoppingBag className="h-8 w-8 text-gray-300" />
        </div>
      </div>

      {/* Content Section */}
      <CardContent className="p-1.5 flex-grow flex flex-col justify-between">
        <div className="mb-1">
          <h3 className="font-medium text-[11px] text-gray-800 leading-snug line-clamp-3 min-h-[2.75em] mb-0.5 break-words">
            {product.name}
          </h3>

          {product.weight && (
            <p className="text-[9px] text-gray-500 font-medium leading-none">
              {product.weight}
            </p>
          )}
        </div>

        {/* Price & Add Button Row */}
        <div className="flex flex-col gap-1.5 mt-auto">
          {/* Price */}
          <div className="flex items-end gap-1 flex-wrap leading-none">
            <span className="text-[11px] font-bold text-gray-900">₹{priceAsNumber.toFixed(0)}</span>
            {mrpAsNumber && mrpAsNumber > priceAsNumber && (
              <span className="text-[9px] text-gray-400 line-through">₹{mrpAsNumber}</span>
            )}
          </div>

          {/* Add Button - Ultra Compact */}
          <div className="w-full">
            {quantity === 0 ? (
              <Button
                variant="outline"
                className="w-full h-6 text-[10px] font-bold text-green-700 border-green-200 bg-green-50 hover:bg-green-100 hover:text-green-800 uppercase tracking-wider rounded-md shadow-none px-0"
                onClick={() => onAddToCart(product)}
                disabled={!isAvailable}
              >
                {isAvailable ? 'ADD' : 'SOLD'}
              </Button>
            ) : (
              <div className="flex items-center justify-between bg-green-50 rounded-md border border-green-200 h-6 px-0.5">
                <button
                  className="w-5 h-full flex items-center justify-center text-green-700 hover:bg-green-200 rounded-sm"
                  onClick={onDecreaseQuantity}
                  disabled={quantity <= 0}
                >
                  <Minus className="h-2.5 w-2.5" />
                </button>
                <span className="font-bold text-[10px] text-green-700">{quantity}</span>
                <button
                  className="w-5 h-full flex items-center justify-center text-green-700 hover:bg-green-200 rounded-sm"
                  onClick={onIncreaseQuantity}
                >
                  <Plus className="h-2.5 w-2.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </CardContent>

      {/* Full-Screen Image Modal using React Portal to escape overflow-hidden */}
      {isModalOpen && product.imageUrl && typeof window !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md transition-opacity duration-300"
          onClick={() => setIsModalOpen(false)}
        >
          <div className="relative max-w-4xl w-full h-full p-4 flex items-center justify-center">
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-4 right-4 text-white hover:bg-white/20 rounded-full h-12 w-12 z-50"
              onClick={(e) => {
                e.stopPropagation();
                setIsModalOpen(false);
              }}
            >
              <X className="h-8 w-8" />
            </Button>
            <img loading="lazy" decoding="async"
              src={product.imageUrl}
              alt={product.name}
              className="max-h-[85vh] max-w-[95vw] object-contain rounded-lg shadow-2xl animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>,
        document.body
      )}
    </Card>
  );
}