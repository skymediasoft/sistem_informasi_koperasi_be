import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SettingSimpananService } from './setting-simpanan/setting-simpanan.service';
import { TransaksiPayrollService } from './transaksi-payroll/transaksi-payroll.service';
import { TransaksiPenarikanService } from './transaksi-penarikan/transaksi-penarikan.service';
import { TransaksiTunaiService } from './transaksi-tunai/transaksi-tunai.service';

const mockDb = () => ({ query: vi.fn(), callWithMessage: vi.fn() });

describe('SettingSimpananService', () => {
  it('updateApply is one CALL with bound params', async () => {
    const db = mockDb();
    db.query.mockResolvedValue({ affectedRows: 1 });
    const svc = new SettingSimpananService(db as any);
    await svc.updateApply({ SimpananPokok: 1, SimpananWajib: 2, SimpananSukarela: 3 });
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.query).toHaveBeenCalledWith('CALL sp_Update_Setting_Simpanan(?, ?, ?)', [1, 2, 3]);
  });

  it('update returns { affected } and rejects empty body', async () => {
    const db = mockDb();
    db.query.mockResolvedValue({ affectedRows: 1 });
    const svc = new SettingSimpananService(db as any);
    expect(await svc.update(1, { SimpananWajib: 5 })).toEqual({ affected: 1 });
    expect(db.query).toHaveBeenCalledWith('UPDATE M_Setting_Simpanan SET SimpananWajib = ? WHERE ID = ?', [5, 1]);
    await expect(svc.update(1, {})).rejects.toThrow(BadRequestException);
  });

  it('findAll returns first row', async () => {
    const db = mockDb();
    db.query.mockResolvedValue([{ ID: 1 }]);
    expect(await new SettingSimpananService(db as any).findAll()).toEqual({ ID: 1 });
  });
});

describe('message-returning submits use callWithMessage', () => {
  it('payroll', async () => {
    const db = mockDb();
    db.callWithMessage.mockResolvedValue('ok');
    const d = new Date();
    expect(await new TransaksiPayrollService(db as any).SubmitTransaksiSimpananPosting({ Tanggal: d } as any, 'u')).toBe('ok');
    expect(db.callWithMessage).toHaveBeenCalledWith(expect.stringContaining('@p_Message'), [d, 'u']);
  });

  it('penarikan: insufficient balance throws before the CALL', async () => {
    const db = mockDb();
    db.query.mockResolvedValue([[{ Saldo: 5 }]]);
    const svc = new TransaksiPenarikanService(db as any);
    await expect(svc.SubmitTransaksiSimpananPenarikan({ Jumlah: 10 } as any, 'u')).rejects.toThrow(new BadRequestException('Saldo tidak mencukupi.'));
    expect(db.callWithMessage).not.toHaveBeenCalled();
  });

  it('penarikan + resign return the message', async () => {
    const db = mockDb();
    db.query.mockResolvedValue([[{ Saldo: 50 }]]);
    db.callWithMessage.mockResolvedValue('success');
    const svc = new TransaksiPenarikanService(db as any);
    expect(await svc.SubmitTransaksiSimpananPenarikan({ Jumlah: 10 } as any, 'u')).toBe('success');
    expect(await svc.SubmitTransaksiSimpananPenarikanResign({} as any, 'u')).toBe('success');
    expect(db.callWithMessage).toHaveBeenCalledTimes(2);
  });

  it('penarikan: GetSaldo returns the SP row with numeric Saldo', async () => {
    const db = mockDb();
    db.query.mockResolvedValue([[{ NoEmployee: 'E1', NoAnggota: '2026-0001', Nama: 'Budi', Saldo: 1100000 }]]);
    const svc = new TransaksiPenarikanService(db as any);
    expect(await svc.GetSaldoSimpananPenarikan({ NoEmployee: 'E1', JenisSimpanan: 'SIMPANAN SUKARELA' })).toEqual({
      NoEmployee: 'E1',
      NoAnggota: '2026-0001',
      Nama: 'Budi',
      JenisSimpanan: 'SIMPANAN SUKARELA',
      Saldo: 1100000,
    });
    expect(db.query).toHaveBeenCalledWith('CALL sp_Transaksi_Penarikan_Simpanan_Get_Saldo(?, ?);', ['E1', 'SIMPANAN SUKARELA']);
  });

  it('penarikan: GetSaldo with no SP row is Saldo 0 (same as submit)', async () => {
    const db = mockDb();
    db.query.mockResolvedValue([[]]);
    const svc = new TransaksiPenarikanService(db as any);
    expect(await svc.GetSaldoSimpananPenarikan({ NoEmployee: 'NONE', JenisSimpanan: 'SIMPANAN POKOK' })).toEqual({
      NoEmployee: 'NONE',
      NoAnggota: null,
      Nama: null,
      JenisSimpanan: 'SIMPANAN POKOK',
      Saldo: 0,
    });
  });

  it('penarikan resign: balance CALL + 404, submit/close via callWithMessage + D3', async () => {
    const db = mockDb();
    const svc = new TransaksiPenarikanService(db as any);
    db.query.mockResolvedValue([[{ NoAnggota: '2026-0001', Nama: 'Budi', StatusTransaksi: 'OK', SimpananSukarela: '30', TotalSaldo: '30' }]]);
    expect(await svc.GetSaldoSimpananPenarikanResign({ NoEmployee: 'E1' })).toMatchObject({ StatusTransaksi: 'OK', SimpananSukarela: 30 });
    expect(db.query).toHaveBeenCalledWith('CALL sp_Transaksi_Penarikan_Simpanan_Resign_Get_Saldo(?);', ['E1']);
    db.query.mockResolvedValue([[{ NoAnggota: 'INVALID', Nama: 'INVALID' }]]);
    await expect(svc.GetSaldoSimpananPenarikanResign({ NoEmployee: 'X' })).rejects.toThrow(NotFoundException);

    const d = new Date();
    db.callWithMessage.mockResolvedValue('Error 45000: saldo kurang');
    await expect(
      svc.SubmitTransaksiSimpananPenarikanResign({ IDPengambilan: 0, Tanggal: d, NoAnggota: "QA'1", SimpananPokok: 1, SimpananWajib: 2, SimpananSukarela: 3 }, 'u'),
    ).rejects.toThrow(BadRequestException);
    expect(db.callWithMessage).toHaveBeenCalledWith(
      'CALL sp_Transaksi_Penarikan_Simpanan_Resign_Submit(?, ?, ?, ?, ?, ?, ?, @p_Message);',
      [0, d, "QA'1", 1, 2, 3, 'u'],
    );
    await expect(svc.CloseTransaksiSimpananPenarikanResign({ IDPengambilan: 9, TanggalTransfer: d, NoRef: 'R1' })).rejects.toThrow(BadRequestException);
    expect(db.callWithMessage).toHaveBeenLastCalledWith('CALL sp_Transaksi_Penarikan_Simpanan_Resign_Close_Transaksi(?, ?, ?, @p_Message);', [9, d, 'R1']);
    expect(db.query).toHaveBeenCalledTimes(2); // no raw SQL pre-check before the submit
  });

  it('tunai submit still returns nothing', async () => {
    const db = mockDb();
    expect(await new TransaksiTunaiService(db as any).SubmitTransaksiSimpananTunai({} as any, 'u')).toBeUndefined();
  });
});
