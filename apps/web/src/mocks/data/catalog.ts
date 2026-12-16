import { CatalogResponse, type Company, type Room, type RoomClass } from '@tpn/contracts';

function mockUuid(group: number, index: number): string {
  const gHex = group.toString(16).padStart(4, '0');
  const iHex = index.toString(16).padStart(12, '0');
  return `00000000-${gHex}-4000-8000-${iHex}`;
}

const ROOM_CLASS_SEEDS = [
  {
    code: 'TWJUI',
    name: 'Twin Junior',
    rackRateVnd: 1_090_000,
    rackRateUsd: '45.00',
    rooms: ['201', '301', '401', '501'],
  },
  {
    code: 'KINDB',
    name: 'King Double',
    rackRateVnd: 1_090_000,
    rackRateUsd: '45.00',
    rooms: ['202', '203', '302', '303', '402', '403', '502', '503'],
  },
  {
    code: 'SUIKIN',
    name: 'Suite King',
    rackRateVnd: 1_290_000,
    rackRateUsd: '52.00',
    rooms: ['204', '304', '404', '504'],
  },
  {
    code: 'DLXFAM',
    name: 'Deluxe Family',
    rackRateVnd: 1_490_000,
    rackRateUsd: '60.00',
    rooms: ['205', '206', '207', '305', '306', '307', '405', '406', '407', '505', '506', '507'],
  },
  {
    code: 'TOWAPT',
    name: 'Tower Apartment',
    rackRateVnd: 1_650_000,
    rackRateUsd: '66.00',
    rooms: ['601', '603', '701', '703'],
  },
  {
    code: 'SUTAPT',
    name: 'Suite Apartment',
    rackRateVnd: 2_550_000,
    rackRateUsd: '102.00',
    rooms: ['602', '702'],
  },
  {
    code: 'STUAPT',
    name: 'Studio Apartment',
    rackRateVnd: 2_250_000,
    rackRateUsd: '90.00',
    rooms: ['604', '605', '606', '704', '705', '706'],
  },
  {
    code: 'SINGLE',
    name: 'Single Room',
    rackRateVnd: 1_200_000,
    rackRateUsd: '48.00',
    rooms: ['801', '802'],
  },
  {
    code: 'DOOM',
    name: 'Doom',
    rackRateVnd: 0,
    rackRateUsd: '0.00',
    rooms: ['9000', '9001'],
  },
] as const;

const HIDDEN_ROOM_NUMBERS = new Set(['801', '802', '9000', '9001']);

const roomClasses: RoomClass[] = [];
const rooms: Room[] = [];
let roomIndex = 1;

for (const [sortIndex, rc] of ROOM_CLASS_SEEDS.entries()) {
  const roomClassId = mockUuid(1, sortIndex + 1);
  roomClasses.push({
    id: roomClassId,
    code: rc.code,
    name: rc.name,
    rackRateVnd: rc.rackRateVnd,
    rackRateUsd: rc.rackRateUsd,
    stdPersons: 2,
    sort: sortIndex,
    priceUpdatedAt: '2026-12-13T08:00:00+07:00',
    priceUpdatedBy: 'Minh',
  });

  for (const number of rc.rooms) {
    const isVirtual = number === '9000' || number === '9001';
    const isRepair = number === '206' || number === '307';
    const isDirty = number === '202' || number === '404' || number === '604';
    const isCleaning = number === '303';

    rooms.push({
      id: mockUuid(2, roomIndex),
      number,
      roomClassId,
      roomClassCode: rc.code,
      floor: isVirtual ? 0 : Number(number.slice(0, -2)),
      area: isVirtual ? 'Ảo' : 'Khu chính',
      isVirtual,
      hkStatus: isRepair ? 'REPAIR' : isCleaning ? 'CLEANING' : isDirty ? 'DIRTY' : 'CLEAN',
      hkNote: isRepair ? 'Bảo trì thiết bị phòng' : null,
      hidden: HIDDEN_ROOM_NUMBERS.has(number),
    });
    roomIndex += 1;
  }
}

const COMPANY_CODES = [
  'WALKIN',
  'BOOKING',
  'AGODA',
  'EXPEDIA',
  'TRAVELOKA',
  'AIRBNB',
  'VNTRIP',
  'DLPĐ',
  'DUSTY TOUR',
  'HAWCO MIỀN TRUNG',
  'HAWACO MIỀN TRUNG',
  'SBAY TRAVEL',
  'GREENTOUR',
  'CLB 67',
  'LOCAL TRAVEL',
  'DANANG SEATOUR',
  'CENT TOUR',
  'FIDITOUR',
  'FACEBOOK',
  'TIKET',
  'SAVARTI',
  'TRAVELLINE',
  'LĐBC',
  'KHACHQUEN',
] as const;

const OTA_CODES = new Set([
  'BOOKING',
  'AGODA',
  'EXPEDIA',
  'TRAVELOKA',
  'AIRBNB',
  'VNTRIP',
  'TIKET',
  'TRAVELLINE',
]);

const companies: Company[] = COMPANY_CODES.map((code, index) => {
  const companyId = mockUuid(3, index + 1);
  return {
    id: companyId,
    code,
    name: code,
    taxCode: OTA_CODES.has(code) || code === 'WALKIN' ? null : `0401${String(100000 + index)}`,
    address: code === 'WALKIN' ? null : 'Đà Nẵng, Việt Nam',
    phone: code === 'WALKIN' ? null : `023638${String(1000 + index)}`,
    email: code === 'WALKIN' ? null : `booking@${code.toLowerCase().replace(/[^a-z0-9]/g, '')}.vn`,
    isOta: OTA_CODES.has(code),
    contacts:
      code === 'SBAY TRAVEL' || code === 'DANANG SEATOUR' || code === 'FIDITOUR'
        ? [
            {
              id: mockUuid(4, index + 1),
              companyId,
              name: `Điều hành ${code}`,
              phone: `0905123${String(100 + index)}`,
              email: `ops@${code.toLowerCase().replace(/[^a-z0-9]/g, '')}.vn`,
            },
          ]
        : [],
  };
});

const VOUCHER_REASONS = [
  'Chi nhà hàng',
  'Chi tiền giặt là',
  'Chi lương',
  'Chi tiền hàng buồng phòng',
  'Chi tiền giặt là cho khách',
  'Chi tiền điện',
  'Chi tiền nước',
  'Chi tiền viễn thông',
  'Chi tiền NCC dịch vụ',
  'Chi TM cho Owner',
  'Chi khác',
  'Chi tiền nhà CC giặt là',
  'Chi ngoài',
  'Chi thưởng',
  'Chi lễ tân',
  'Chi văn phòng phẩm',
  'Chi mua đồ free',
  'Mua công cụ dụng cụ cho khách sạn',
  'Chi đồng phục khách sạn',
  'Chi tiền đi chợ',
  'Chi casual',
] as const;

export const MOCK_STAFF_USERS = [
  { id: mockUuid(13, 1), username: 'admin', fullName: 'Quản Trị Hệ Thống' },
  { id: mockUuid(13, 2), username: 'huyen', fullName: 'Huyền' },
  { id: mockUuid(13, 3), username: 'duong', fullName: 'Dương' },
  { id: mockUuid(13, 4), username: 'thuy', fullName: 'Thủy' },
  { id: mockUuid(13, 5), username: 'quy', fullName: 'Quý' },
  { id: mockUuid(13, 6), username: 'nhattan', fullName: 'Nhật Tân' },
  { id: mockUuid(13, 7), username: 'dung', fullName: 'Dũng' },
  { id: mockUuid(13, 8), username: 'loan', fullName: 'Loan' },
  { id: mockUuid(13, 9), username: 'minh', fullName: 'Minh' },
  { id: mockUuid(13, 10), username: 'hoa', fullName: 'Hòa' },
] as const;

export const mockCatalog: CatalogResponse = CatalogResponse.parse({
  roomClasses,
  rooms,
  companies,
  customerTypes: ['OTA', 'TA', 'WALKIN', 'CORP', 'AGE', 'FIT', 'KHACHQUEN'].map((code, i) => ({
    id: mockUuid(5, i + 1),
    code,
    name: code,
  })),
  markets: ['TT CHÂU ÂU', 'CHÂU Á'].map((code, i) => ({
    id: mockUuid(6, i + 1),
    code,
    name: code,
  })),
  provinces: ['HCM', 'TTH', 'DN', 'KH', 'CT', 'LX'].map((code, i) => ({
    id: mockUuid(7, i + 1),
    code,
    name: code,
  })),
  salePlaces: [
    { id: mockUuid(8, 1), code: 'RECEPTION', name: 'Quầy lễ tân' },
    { id: mockUuid(8, 2), code: 'OTA', name: 'Kênh OTA' },
    { id: mockUuid(8, 3), code: 'SALES', name: 'Phòng kinh doanh' },
  ],
  paymentMethods: [
    { id: mockUuid(9, 1), code: 'CASH', name: 'Tiền mặt', isDebt: false },
    { id: mockUuid(9, 2), code: 'DEBT', name: 'Nợ thanh toán', isDebt: true },
    { id: mockUuid(9, 3), code: 'CARD', name: 'Thẻ', isDebt: false },
    { id: mockUuid(9, 4), code: 'BANK_TRANSFER', name: 'Chuyển khoản', isDebt: false },
    { id: mockUuid(9, 5), code: 'OTHER', name: 'Khác', isDebt: false },
    { id: mockUuid(9, 6), code: 'VISA', name: 'Thẻ Visa', isDebt: false },
    { id: mockUuid(9, 7), code: 'MASTERCARD', name: 'MasterCard', isDebt: false },
  ],
  currencies: [
    { code: 'VND', rateToVnd: 1 },
    { code: 'USD', rateToVnd: 25_000 },
  ],
  priceTypes: [
    { id: mockUuid(10, 1), code: 'CB', name: 'CB', isFoc: false },
    { id: mockUuid(10, 2), code: 'FOC', name: 'FOC', isFoc: true },
    { id: mockUuid(10, 3), code: 'GIA KHUYEN MAI', name: 'Giá khuyến mãi', isFoc: false },
  ],
  discountPresets: [
    { id: mockUuid(11, 1), percent: 5 },
    { id: mockUuid(11, 2), percent: 10 },
  ],
  voucherReasons: VOUCHER_REASONS.map((name, i) => ({
    id: mockUuid(12, i + 1),
    code: `VR${String(i + 1).padStart(2, '0')}`,
    name,
  })),
  nations: [
    { iso3: 'VNM', nameVi: 'Việt Nam', nameEn: 'Vietnam' },
    { iso3: 'KOR', nameVi: 'Hàn Quốc', nameEn: 'South Korea' },
    { iso3: 'JPN', nameVi: 'Nhật Bản', nameEn: 'Japan' },
    { iso3: 'CHN', nameVi: 'Trung Quốc', nameEn: 'China' },
    { iso3: 'USA', nameVi: 'Hoa Kỳ', nameEn: 'United States' },
    { iso3: 'GBR', nameVi: 'Vương quốc Anh', nameEn: 'United Kingdom' },
    { iso3: 'FRA', nameVi: 'Pháp', nameEn: 'France' },
    { iso3: 'DEU', nameVi: 'Đức', nameEn: 'Germany' },
    { iso3: 'AUS', nameVi: 'Úc', nameEn: 'Australia' },
    { iso3: 'SGP', nameVi: 'Singapore', nameEn: 'Singapore' },
    { iso3: 'THA', nameVi: 'Thái Lan', nameEn: 'Thailand' },
  ],
  users: [...MOCK_STAFF_USERS],
});
