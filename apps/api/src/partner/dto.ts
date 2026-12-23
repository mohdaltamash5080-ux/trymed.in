import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsObject, IsEmail, IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export class RegisterPharmacyDto {
  @IsString({ message: 'Enter the pharmacy name' }) @MinLength(2, { message: 'Pharmacy name is too short' }) @MaxLength(120) pharmacyName: string;
  @IsString({ message: 'Enter the owner\'s name' }) @MinLength(2, { message: 'Owner\'s name is too short' }) @MaxLength(120) ownerName: string;
  @Matches(/^[6-9][0-9]{9}$/, { message: 'Enter a valid 10-digit mobile number' }) contactNumber: string;
  @IsEmail({}, { message: 'Enter a valid email address' }) @MaxLength(200) contactEmail: string;
  @IsString() @MinLength(5, { message: 'Enter the complete address (at least 5 characters)' }) @MaxLength(250) addressLine: string;
  @IsOptional() @IsString() @MaxLength(100) locality?: string;
  @Matches(/^[1-9][0-9]{5}$/, { message: 'Enter a valid 6-digit PIN code' }) pincode: string;
  @IsLatitude({ message: 'Enter a valid latitude, for example 28.5608' }) lat: number;
  @IsLongitude({ message: 'Enter a valid longitude, for example 77.2870' }) lng: number;
  @IsString() @MinLength(4, { message: 'Enter the drug licence number (at least 4 characters)' }) @MaxLength(40) drugLicenceNumber: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Licence validity must be YYYY-MM-DD' }) drugLicenceValidUntil: string;
  @IsString() @MinLength(2, { message: 'Enter the pharmacist\'s name' }) @MaxLength(120) pharmacistName: string;
  @IsString() @MinLength(3, { message: 'Enter the pharmacist registration number' }) @MaxLength(40) pharmacistRegistrationNumber: string;
  @IsOptional() @Matches(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, { message: 'GSTIN must be 15 characters, for example 07AABCU9603R1ZM. Leave it empty if you do not have one.' }) gstin?: string;
  @Matches(/^[0-9]{9,18}$/, { message: 'Enter a valid bank account number' }) bankAccountNumber: string;
  @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/, { message: 'IFSC must be 11 characters: 4 letters, the digit 0, then 6 letters or digits (for example SBIN0001234). Check that the fifth character is a zero, not the letter O.' }) bankIfsc: string;
  @Matches(HHMM, { message: 'Enter the opening time as HH:MM' }) opensAt: string;
  @Matches(HHMM, { message: 'Enter the closing time as HH:MM' }) closesAt: string;
  @Type(() => Number) @IsInt({ message: 'Delivery radius must be a whole number of metres' }) @Min(500, { message: 'Delivery radius must be at least 500 metres' }) @Max(10000, { message: 'Delivery radius can be at most 10000 metres' }) deliveryRadiusM: number;
  @IsOptional() @IsIn(['trymed', 'store'], { message: 'Choose who manages delivery: TRYMED or your store' }) deliveryMode?: 'trymed' | 'store';
}

export class AddInventoryDto {
  @IsUUID() medicineId: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter the MRP in rupees, for example 45.00' }) @Min(0.01, { message: 'MRP must be more than zero' }) @Max(1000000) mrp: number;    // printed on the pack, rupees
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter the price in rupees, for example 42.50' }) @Min(0.01, { message: 'Price must be more than zero' }) @Max(1000000) price: number;  // the pharmacy's selling price, rupees
  @Type(() => Number) @IsInt() @Min(0) @Max(100000) quantity: number;
}

export class UpdateInventoryDto {
  @IsOptional() @IsBoolean() isAvailable?: boolean;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(1000000) price?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(1000000) mrp?: number;
}

export class AdjustStockDto {
  @Type(() => Number) @IsInt() @Min(-100000) @Max(100000) delta: number;
  @IsString() @MinLength(3) @MaxLength(200) reason: string;
}

export class AcceptingDto { @IsBoolean() accepting: boolean; }
export class CsvImportDto { @IsString() @MaxLength(2_000_000) csv: string; }
export class DecisionDto {
  @IsIn(['start_review', 'approve', 'reject', 'request_documents', 'suspend']) decision: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class HoursDto {
  @IsObject() weekly: Record<string, { open: boolean; from: string; to: string }>;
  @IsArray() specialDays: { date: string; closed: boolean; from?: string; to?: string }[];
}

export class DeliveryModeDto {
  @IsIn(['trymed', 'store'], { message: 'Choose who manages delivery: TRYMED or your store' }) deliveryMode: 'trymed' | 'store';
}

export class RadiusDto {
  @Type(() => Number) @IsInt({ message: 'Delivery radius must be a whole number of metres' }) @Min(500, { message: 'Delivery radius must be at least 500 metres' }) @Max(10000, { message: 'Delivery radius can be at most 10000 metres' }) radiusM: number;
}

/** A medicine a pharmacy asks TRYMED to add. It is always created as prescription-only and hidden until an admin approves it. */
export class SubmitMedicineDto {
  @IsString() @MinLength(2) @MaxLength(150) name: string;
  @IsOptional() @IsString() @MaxLength(100) brand?: string;
  @IsOptional() @IsString() @MaxLength(150) genericName?: string;
  @IsOptional() @IsString() @MaxLength(150) manufacturer?: string;
  @IsOptional() @IsString() @MaxLength(300) composition?: string;
  @IsOptional() @IsString() @MaxLength(60) strength?: string;
  @IsString() @MinLength(1) @MaxLength(80) packSize: string;
  @Matches(/^[a-z0-9-]+$/) categorySlug: string;
}
