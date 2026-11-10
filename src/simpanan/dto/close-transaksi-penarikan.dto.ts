import { IsString, IsDate, IsNumber, IsNotEmpty, MaxLength } from 'class-validator';

export class CloseTransaksiPenarikanDto {
    @IsNumber()
    @IsNotEmpty()
    IDPengambilan: number;

    @IsDate()
    @IsNotEmpty()
    TanggalTransfer: Date;

    @IsString()
    @IsNotEmpty()
    @MaxLength(10) // p_NoRef VARCHAR(10) in sp_Transaksi_Penarikan_Simpanan_Close_Transaksi
    NoRef: string;
}