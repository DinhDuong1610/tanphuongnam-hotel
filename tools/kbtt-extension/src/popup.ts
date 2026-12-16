import { KbttExtResponse, OneHotelExtResponse } from './protocol';

const english = navigator.language.toLowerCase().startsWith('en');
const texts = english ? {
  subtitle: 'Data sync', portal: 'Residence declaration portal', checking: 'Checking',
  yes: 'Signed in', no: 'Not signed in', error: 'Connection unavailable',
  checkingHint: 'Checking the browser sign-in session.',
  yesHint: 'Ready to read data using your browser session.',
  noHint: 'Open the site and sign in to prepare for data sync.',
  errorHint: 'Close and reopen this popup to check again.',
  open: 'Open portal', ohOpen: 'Open One Hotel', webOpen: 'Open Data sync page',
  webError: 'Unable to open the page. Please try again.',
  privacy: 'Read-only — passwords and sign-in sessions never leave your browser', version: 'Version',
} : {
  subtitle: 'Đồng bộ dữ liệu', portal: 'Cổng khai báo lưu trú', checking: 'Đang kiểm tra',
  yes: 'Đã đăng nhập', no: 'Chưa đăng nhập', error: 'Không thể kết nối',
  checkingHint: 'Đang kiểm tra phiên đăng nhập trong trình duyệt.',
  yesHint: 'Sẵn sàng đọc dữ liệu bằng phiên đăng nhập hiện tại.',
  noHint: 'Mở trang và đăng nhập để chuẩn bị đồng bộ dữ liệu.',
  errorHint: 'Đóng và mở lại tiện ích để kiểm tra lại.',
  open: 'Mở cổng', ohOpen: 'Mở One Hotel', webOpen: 'Mở trang Đồng bộ dữ liệu',
  webError: 'Không thể mở trang. Vui lòng thử lại.',
  privacy: 'Chỉ đọc dữ liệu — mật khẩu và phiên đăng nhập không rời trình duyệt', version: 'Phiên bản',
};

const element = (id: string) => document.getElementById(id)!;
function labelButton(id: string, label: string, arrow = '↗') {
  const button = element(id);
  button.textContent = `${label} `;
  const glyph = document.createElement('span');
  glyph.setAttribute('aria-hidden', 'true');
  glyph.textContent = arrow;
  button.append(glyph);
}

document.documentElement.lang = english ? 'en' : 'vi';
document.title = `Tân Phương Nam · ${texts.subtitle}`;
element('subtitle').textContent = texts.subtitle;
element('portal-title').textContent = texts.portal;
element('version').textContent = `v${__VERSION__}`;
element('version').setAttribute('aria-label', `${texts.version} ${__VERSION__}`);
element('privacy').textContent = texts.privacy;
labelButton('web-open', texts.webOpen, '→');
element('web-open').addEventListener('click', () => {
  element('web-error').hidden = true;
  void chrome.tabs.create({ url: `${__WEB_ORIGINS__[0]}/residence/portal-sync` }).catch(() => {
    element('web-error').textContent = texts.webError;
    element('web-error').hidden = false;
  });
});

for (const oneHotel of [false, true]) {
  const status = element(oneHotel ? 'oh-status' : 'status');
  const hint = element(oneHotel ? 'oh-hint' : 'hint');
  const buttonId = oneHotel ? 'oh-open' : 'open';
  const schema = oneHotel ? OneHotelExtResponse : KbttExtResponse;
  const render = (state: 'checking' | 'signed-in' | 'signed-out' | 'error') => {
    status.dataset.state = state;
    status.textContent = state === 'signed-in' ? texts.yes : state === 'signed-out' ? texts.no : state === 'checking' ? texts.checking : texts.error;
    hint.textContent = state === 'signed-in' ? texts.yesHint : state === 'signed-out' ? texts.noHint : state === 'checking' ? texts.checkingHint : texts.errorHint;
  };
  labelButton(buttonId, oneHotel ? texts.ohOpen : texts.open);
  render('checking');
  element(buttonId).addEventListener('click', () => {
    void chrome.runtime.sendMessage({ type: oneHotel ? 'OH_OPEN_LOGIN' : 'OPEN_LOGIN' }).then(result => {
      if (!schema.parse(result).ok) render('error');
    }).catch(() => render('error'));
  });
  void chrome.runtime.sendMessage({ type: oneHotel ? 'OH_PING' : 'PING' }).then(result => {
    const response = schema.parse(result);
    render(response.ok && 'loggedIn' in response ? (response.loggedIn ? 'signed-in' : 'signed-out') : 'error');
  }).catch(() => render('error'));
}
