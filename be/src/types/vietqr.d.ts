declare module 'vietqr' {
  interface VietQrOptions {
    bank: string;
    accountName: string;
    accountNumber: string;
    amount: string;
    memo: string;
    media: 'png' | 'jpg' | 'svg';
  }

  interface VietQrResult {
    data: {
      code: string;
      data: {
        qrCode: string;
        qrDataURL: string | null;
      };
    };
  }

  export class VietQR {
    genQRCodeBase64(options: VietQrOptions): Promise<VietQrResult | Error>;
  }
}
