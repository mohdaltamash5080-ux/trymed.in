import { Equals, IsString, MaxLength } from 'class-validator';

export class AcceptAgreementDto {
  @IsString() @MaxLength(20) version: string;
  @IsString({ message: 'Type your full name to sign' }) @MaxLength(120) signedName: string;
  @Equals(true, { message: 'Tick the box to confirm you have read and accept' }) confirmed: boolean;
}
