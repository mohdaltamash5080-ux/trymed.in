import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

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
}

export class AddInventoryDto {
  @IsUUID() medicineId: string;
  @Type(() => Number) @IsNumber() @Min(0.01) mrp: number;            // rupees
  @Type(() => Number) @IsNumber() @Min(0.01) sellingPrice: number;   // rupees
  @Type(() => Number) @IsInt() @Min(0) @Max(100000) quantity: number;
  @IsOptional() @IsString() @MaxLength(40) batchNumber?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expiryDate?: string;
}

export class UpdateInventoryDto {
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.01) mrp?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.01) sellingPrice?: number;
  @IsOptional() @IsBoolean() isAvailable?: boolean;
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
