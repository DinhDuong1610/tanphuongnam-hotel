import { KbttExtResponse, OneHotelExtResponse } from './protocol';
const texts = navigator.language.startsWith('en')
  ? { version: 'Version', yes: 'Portal signed in: Yes', no: 'Portal signed in: No', error: 'Unable to connect to the extension', open: 'Open declaration portal', ohYes: 'One Hotel signed in: Yes', ohNo: 'One Hotel signed in: No', ohOpen: 'Open One Hotel login' }
  : { version: 'Phiên bản', yes: 'Đăng nhập cổng: Có', no: 'Đăng nhập cổng: Không', error: 'Không thể kết nối tiện ích', open: 'Mở cổng khai báo', ohYes: 'Đăng nhập One Hotel: Có', ohNo: 'Đăng nhập One Hotel: Không', ohOpen: 'Đăng nhập One Hotel' };
document.getElementById('version')!.textContent = `${texts.version} ${__VERSION__}`;
for (const oneHotel of [false, true]) {
  const status = document.getElementById(oneHotel ? 'oh-status' : 'status')!;
  const button = document.getElementById(oneHotel ? 'oh-open' : 'open')!;
  const schema = oneHotel ? OneHotelExtResponse : KbttExtResponse;
  button.textContent = oneHotel ? texts.ohOpen : texts.open;
  button.addEventListener('click', () => {
    void chrome.runtime.sendMessage({ type: oneHotel ? 'OH_OPEN_LOGIN' : 'OPEN_LOGIN' }).then(result => {
      if (!schema.parse(result).ok) status.textContent = texts.error;
    }).catch(() => { status.textContent = texts.error; });
  });
  void chrome.runtime.sendMessage({ type: oneHotel ? 'OH_PING' : 'PING' }).then(result => {
    const response = schema.parse(result);
    status.textContent = response.ok && 'loggedIn' in response
      ? (response.loggedIn ? (oneHotel ? texts.ohYes : texts.yes) : (oneHotel ? texts.ohNo : texts.no)) : texts.error;
  }).catch(() => { status.textContent = texts.error; });
}
