import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ViewTransaksiPenarikanDto  } from '../dto/view-transaksi-penarikan.dto';
import { SubmitTransaksiPenarikanDto } from '../dto/submit-transaksi-penarikan.dto';
import { GetSaldoPenarikanDto } from '../dto/get-saldo-penarikan.dto';
import { GetSaldoPenarikanResignDto } from '../dto/get-saldo-penarikan-resign.dto';
import { DatabaseService } from '../../database/database.service';
import { CloseTransaksiPenarikanDto } from '../dto/close-transaksi-penarikan.dto';
import { SubmitTransaksiPenarikanResignDto } from '../dto/submit-transaksi-penarikan-resign.dto';

@Injectable()
export class TransaksiPenarikanService {
	constructor(private readonly db: DatabaseService) {}

	// D3: SP p_Message 'Error ...' -> 400
	private async callChecked(sql: string, params: unknown[]) {
		const msg = await this.db.callWithMessage(sql, params);
		if (msg?.startsWith('Error ')) throw new BadRequestException(msg);
		return msg;
	}

	// penarikan biasa
	async ViewTransaksiSimpananPenarikan(dto: ViewTransaksiPenarikanDto) {
		const queryResult = await this.db.query('CALL sp_Transaksi_Penarikan_Simpanan_View(?, ?, ?, ?);',
			[dto.Status, dto.DateFrom, dto.DateTo, dto.NoKaryawan]
		);

		return queryResult[0];
	}

	async GetTransaksiSimpananPenarikan(idPengambilan: number) {
		const queryResult = await this.db.query('CALL sp_Transaksi_Penarikan_Simpanan_Get(?);',
			[idPengambilan]
		);
		return queryResult[0];	
	}

	// select b.NoEmployee, b.NoAnggota, b.Nama, SUM(Jumlah) as Saldo
	private async fetchSaldoRow(noEmployee: string, jenisSimpanan: string) {
		const saldoTable = await this.db.query('CALL sp_Transaksi_Penarikan_Simpanan_Get_Saldo(?, ?);',
			[noEmployee, jenisSimpanan]
		);

		return saldoTable?.[0]?.[0];
	}

	async GetSaldoSimpananPenarikan(dto: GetSaldoPenarikanDto) {
		const rowSaldo = await this.fetchSaldoRow(dto.NoEmployee, dto.JenisSimpanan);

		// SP tidak mengembalikan baris bila anggota tidak ditemukan / bukan AKTIF / belum ada mutasi,
		// sama seperti cek saldo di submit: dianggap saldo 0.
		return {
			NoEmployee: rowSaldo?.NoEmployee ?? dto.NoEmployee,
			NoAnggota: rowSaldo?.NoAnggota ?? null,
			Nama: rowSaldo?.Nama ?? null,
			JenisSimpanan: dto.JenisSimpanan,
			Saldo: Number(rowSaldo?.Saldo ?? 0),
		};
	}

	async SubmitTransaksiSimpananPenarikan(dto: SubmitTransaksiPenarikanDto, createdUser: string) {
		const rowSaldo = await this.fetchSaldoRow(dto.NoEmployee, dto.JenisSimpanan);
		const totalSaldo = Number(rowSaldo?.Saldo ?? 0);

		if(totalSaldo < dto.Jumlah) {
			throw new BadRequestException('Saldo tidak mencukupi.');
		}

		return this.callChecked('CALL sp_Transaksi_Penarikan_Simpanan_Submit(?, ?, ?, ?, ?, ?, ?, @p_Message);',
			[dto.IDPengambilan, dto.IDTransaksiSimpanan, dto.Tanggal, dto.NoEmployee, dto.JenisSimpanan, dto.Jumlah, createdUser]
		);
	}

	async CloseTransaksiSimpananPenarikan(dto: CloseTransaksiPenarikanDto) {
		const queryResult = await this.db.query('CALL sp_Transaksi_Penarikan_Simpanan_Close_Transaksi(?, ?, ?);',
			[dto.IDPengambilan, dto.TanggalTransfer, dto.NoRef]
		);

		return queryResult[0];
	}

	// penarikan resign
	async ViewTransaksiSimpananPenarikanResign(dto: ViewTransaksiPenarikanDto) {
		const queryResult = await this.db.query('CALL sp_Transaksi_Penarikan_Simpanan_Resign_View(?, ?, ?, ?);',
			[dto.Status, dto.DateFrom, dto.DateTo, dto.NoKaryawan]
		);

		return queryResult[0];
	}

	async GetTransaksiSimpananPenarikanResign(idPengambilan: number) {
		const queryResult = await this.db.query('CALL sp_Transaksi_Penarikan_Simpanan_Resign_Get(?);',
			[idPengambilan]
		);
		return queryResult[0];	
	}

	async GetSaldoSimpananPenarikanResign(dto: GetSaldoPenarikanResignDto) {
		const saldoTable = await this.db.query('CALL sp_Transaksi_Penarikan_Simpanan_Resign_Get_Saldo(?);',
			[dto.NoEmployee]
		);
		const rowSaldo = saldoTable?.[0]?.[0];

		// SP lama mengembalikan 'INVALID', SP baru boleh NULL / tanpa baris
		if (!rowSaldo?.NoAnggota || rowSaldo.NoAnggota === 'INVALID') {
			throw new NotFoundException(`Anggota aktif dengan NoEmployee ${dto.NoEmployee} tidak ditemukan.`);
		}

		return {
			NoAnggota: rowSaldo.NoAnggota,
			Nama: rowSaldo.Nama,
			StatusTransaksi: rowSaldo.StatusTransaksi ?? null,
			StatusPinjaman: rowSaldo.StatusPinjaman ?? null,
			SimpananPokok: Number(rowSaldo.SimpananPokok ?? 0),
			SimpananWajib: Number(rowSaldo.SimpananWajib ?? 0),
			SimpananSukarela: Number(rowSaldo.SimpananSukarela ?? 0),
			TotalSaldo: Number(rowSaldo.TotalSaldo ?? 0),
		};
	}

	// semua cek bisnis (anggota, OPEN, pinjaman, saldo) ada di SP, di dalam transaksinya
	async SubmitTransaksiSimpananPenarikanResign(dto: SubmitTransaksiPenarikanResignDto, createdUser: string) {
		return this.callChecked('CALL sp_Transaksi_Penarikan_Simpanan_Resign_Submit(?, ?, ?, ?, ?, ?, ?, @p_Message);',
			[dto.IDPengambilan, dto.Tanggal, dto.NoAnggota, dto.SimpananPokok, dto.SimpananWajib, dto.SimpananSukarela, createdUser]
		);
	}

	async CloseTransaksiSimpananPenarikanResign(dto: CloseTransaksiPenarikanDto) {
		return this.callChecked('CALL sp_Transaksi_Penarikan_Simpanan_Resign_Close_Transaksi(?, ?, ?, @p_Message);',
			[dto.IDPengambilan, dto.TanggalTransfer, dto.NoRef]
		);
	}
}
