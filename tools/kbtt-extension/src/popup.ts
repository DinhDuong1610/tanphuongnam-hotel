import { KbttExtResponse } from './protocol';
const texts = navigator.language.startsWith('en')
  ? { version: 'Version', yes: 'Portal signed in: Yes', no: 'Portal signed in: No', error: 'Unable to connect to the extension', open: 'Open declaration portal' }
  : { version: 'Phiên bản', yes: 'Đăng nhập cổng: Có', no: 'Đăng nhập cổng: Không', error: 'Không thể kết nối tiện ích', open: 'Mở cổng khai báo' };
document.getElementById('version')!.textContent = `${texts.version} ${__VERSION__}`;
const status = document.getElementById('status')!;
const button = document.getElementById('open')!;
button.textContent = texts.open;
button.addEventListener('click', () => {
  void chrome.runtime.sendMessage({ type: 'OPEN_LOGIN' }).then(result => {
    if (!KbttExtResponse.parse(result).ok) status.textContent = texts.error;
  }).catch(() => { status.textContent = texts.error; });
});
void chrome.runtime.sendMessage({ type: 'PING' }).then(result => {
  const response = KbttExtResponse.parse(result);
  status.textContent = response.ok && 'loggedIn' in response ? (response.loggedIn ? texts.yes : texts.no) : texts.error;
}).catch(() => { status.textContent = texts.error; });
