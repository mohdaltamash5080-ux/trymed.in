import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export class RegisterPharmacyDto {
  @IsString() @MinLength(2) @MaxLength(120) pharmacyName: string;
  @IsString() @MinLength(2) @MaxLength(120) ownerName: string;
  @Matches(/^[6-9][0-9]{9}$/, { message: 'Enter a valid 10-digit mobile number' }) contactNumber: string;
  @IsString() @MaxLength(200) contactEmail: string;
  @IsString() @MinLength(5) @MaxLength(250) addressLine: string;
  @IsOptional() @IsString() @MaxLength(100) locality?: string;
  @Matches(/^[1-9][0-9]{5}$/, { message: 'Enter a valid 6-digit PIN code' }) pincode: string;
  @IsLatitude() lat: number;
  @IsLongitude() lng: number;
  @IsString() @MinLength(4) @MaxLength(40) drugLicenceNumber: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Licence validity must be YYYY-MM-DD' }) drugLicenceValidUntil: string;
  @IsString() @MinLength(2) @MaxLength(120) pharmacistName: string;
  @IsString() @MinLength(3) @MaxLength(40) pharmacistRegistrationNumber: string;
  @IsOptional() @Matches(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, { message: 'Invalid GSTIN' }) gstin?: string;
  @Matches(/^[0-9]{9,18}$/, { message: 'Enter a valid bank account number' }) bankAccountNumber: string;
  @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/, { message: 'Enter a valid IFSC code' }) bankIfsc: string;
  @Matches(HHMM) opensAt: string;
  @Matches(HHMM) closesAt: string;
  @Type(() => Number) @IsInt() @Min(500) @Max(10000) deliveryRadiusM: number;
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
