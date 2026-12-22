import React from "react";
import { Star } from "lucide-react";

interface StarRatingProps {
  rating: number;
  onRatingChange: (rating: number) => void;
  readonly?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export const StarRating: React.FC<StarRatingProps> = ({
  rating,
  onRatingChange,
  readonly = false,
  size = "md",
  className = "",
}) => {
  const sizeClasses = {
    sm: "h-4 w-4",
    md: "h-6 w-6",
    lg: "h-8 w-8",
  };

  const starClass = (star: number) =>
    `${sizeClasses[size]} transition-colors ${
      star <= rating
        ? "fill-yellow-400 text-yellow-400"
        : `text-gray-300 ${readonly ? "" : "hover:text-yellow-300"}`
    }`;

  if (readonly) {
    return (
      <div
        role="img"
        aria-label={`${rating} out of 5 stars`}
        className={`flex gap-1 ${className}`}
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <Star key={star} aria-hidden className={starClass(star)} />
        ))}
      </div>
    );
  }

  return (
    <div role="group" aria-label="Star rating" className={`flex gap-1 ${className}`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          aria-label={`${star} star${star === 1 ? "" : "s"}`}
          aria-pressed={star === rating}
          className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onRatingChange(star)}
        >
          <Star aria-hidden className={starClass(star)} />
        </button>
      ))}
    </div>
  );
};
