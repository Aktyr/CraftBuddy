import { BeerType } from "./index";

export interface LiquidLayer {
  /** Стабильный идентификатор слоя (id чекина). По нему React и анимация отличают слой от соседнего. */
  id: string;
  beerType: BeerType;
  /** Доля внутренней высоты бокала, 0..1. */
  heightRatio: number;
}
