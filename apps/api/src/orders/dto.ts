import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class CartLineDto {
  @IsUUID() medicineId: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10) quantity: number;
}

export class CheckoutDto {
  @IsUUID() addressId: string;
  @IsOptional() @IsUUID() pharmacyId?: string;           // required for cart checkout
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => CartLineDto) items?: CartLineDto[];
  @IsOptional() @IsUUID() quotationId?: string;           // prescription checkout
  @IsOptional() @IsUUID() prescriptionId?: string;        // an uploaded prescription that goes with this order; the pharmacist checks it after the order is placed
  @IsIn(['cod', 'online']) paymentMethod: string;
  @IsOptional() @IsString() @MaxLength(64) idempotencyKey?: string;
  @IsOptional() @IsISO8601() scheduledFor?: string;       // start of a delivery window from GET /orders/slots; omitted = as soon as possible
  @IsOptional() @IsBoolean() nearest?: boolean;           // send the order to the pharmacy with the shortest delivery time instead of a chosen one (cart orders delivered as soon as possible)
  @IsOptional() @IsInt() @Min(0) expectedItemsTotalPaise?: number;    // the item total the customer saw; with nearest dispatch the order is refused if the prices changed
  @IsOptional() @IsInt() @Min(0) expectedDeliveryFeePaise?: number;   // the fee the customer saw; the order is refused if it changed
}

export class CancelDto { @IsOptional() @IsString() @MaxLength(300) reason?: string; }
export class OrderActionDto {
  @IsIn(['accept', 'reject', 'packing', 'ready', 'dispatch', 'deliver', 'fail']) action: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class RatingDto {
  @IsOptional() @IsInt() @Min(1) @Max(5) pharmacyStars?: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) deliveryStars?: number;
  @IsOptional() @IsString() @MaxLength(300) pharmacyComment?: string;
  @IsOptional() @IsString() @MaxLength(300) deliveryComment?: string;
}
