import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export class PatientDto {
  @IsString() @MinLength(1) @MaxLength(100) name: string;
  @IsOptional() @IsString() @MaxLength(40) relation?: string;
}

export class MessageDto { @IsString() @MinLength(1) @MaxLength(1000) body: string; }

export class PrescriptionDecisionDto {
  @IsIn(['start_review', 'clarify', 'approve', 'reject']) action: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) validUntil?: string;
}

export class QuoteItemDto {
  @IsUUID() medicineId: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(20) quantity: number;
  @IsOptional() @IsBoolean() isSubstitute?: boolean;
  @IsOptional() @IsString() @MaxLength(300) substituteNote?: string;
}
export class QuotationDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => QuoteItemDto) items: QuoteItemDto[];
}
export class QuoteResponseDto {
  @IsBoolean() accept: boolean;
  @IsOptional() @IsBoolean() acceptSubstitutes?: boolean;
}

export class CallbackDto {
  @IsUUID() pharmacyId: string;
  @IsString() @MinLength(3) @MaxLength(500) concern: string;
  @Matches(/^[6-9][0-9]{9}$/, { message: 'Enter a valid 10-digit mobile number' }) phone: string;
}
export class CallbackUpdateDto {
  @IsIn(['contacted', 'closed']) status: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
