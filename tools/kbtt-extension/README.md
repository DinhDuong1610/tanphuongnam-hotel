# TPN KBTT Sync

Tiện ích Chrome Manifest V3 dùng phiên đăng nhập bằng cookie HttpOnly của cổng KBTT trên cùng máy để đọc dữ liệu. Tiện ích không đăng nhập hộ, không nhập mật khẩu/CAPTCHA, không gửi khai báo lên cổng. Trình duyệt tự gửi cookie khi fetch trong tab cổng với `credentials: 'include'`; tiện ích không đọc, lưu hay gửi giá trị cookie về trang web, API khách sạn hoặc log. Không đọc localStorage, tìm JWT hay thêm header Authorization.

## Build

Yêu cầu Node.js >= 22, npm và Chrome >= 120. Chạy từ thư mục gốc repo:

```powershell
npm install
$env:TPN_WEB_ORIGINS = 'https://hotel.example.vn,http://localhost:3000'
npm run build -w @tpn/kbtt-extension
```

Bash:

```bash
TPN_WEB_ORIGINS='https://hotel.example.vn,http://localhost:3000' npm run build -w @tpn/kbtt-extension
```

Nếu không đặt biến, mặc định `http://localhost:3000`. Danh sách phân cách bằng dấu phẩy; mỗi phần phải là origin HTTP(S) đầy đủ, không có đường dẫn, dấu `/` cuối hoặc wildcard. Chỉ cấu hình những origin khách sạn tin cậy. Build đóng gói code và zod cục bộ vào `tools/kbtt-extension/dist/`, không dùng mã từ CDN. Manifest có quyền `tabs`, `scripting`, `storage`, `alarms`, hai host cổng, host One Hotel và các origin web đã chọn. Chrome match pattern không phân biệt port; content script và service worker kiểm tra lại origin đầy đủ, gồm port, trước khi nhận yêu cầu.

## Cài và cập nhật

1. Mở `chrome://extensions`, bật **Developer mode**.
2. Chọn **Load unpacked**, chọn thư mục `tools/kbtt-extension/dist/`.
3. Mở popup của **TPN KBTT Sync**, kiểm tra phiên bản và trạng thái đăng nhập.
4. Bấm **Mở cổng** để tới `/auth/login`; tự đăng nhập bằng tài khoản cổng và CAPTCHA.
5. Tải lại trang web khách sạn để nạp content script và đồng bộ.

Khi cập nhật code hoặc origins: build lại, bấm nút **Reload** của tiện ích trong `chrome://extensions`, rồi tải lại trang web khách sạn. Giữ nguyên thư mục `dist/` trong suốt thời gian dùng tiện ích.

## Giao thức cho web

Chỉ nhận message từ chính cửa sổ trên origin cho phép, không nhận iframe. `id` là chuỗi 1–128 ký tự do web tạo cho từng request. Các schema lấy trực tiếp từ `packages/contracts/src/portal-sync.ts`.

```javascript
window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== location.origin) return;
  if (event.data?.source !== 'tpn-kbtt-ext') return;
  // READY: { source, type: 'READY', version }
  // Phản hồi: { source, id, ok, ...KbttExtResponse }
});
window.postMessage({ source: 'tpn-web', id: 'ping-1', type: 'PING' }, location.origin);
window.postMessage({ source: 'tpn-web', id: 'login-1', type: 'OPEN_LOGIN' }, location.origin);
window.postMessage({
  source: 'tpn-web', id: 'fetch-1', type: 'FETCH', kind: 'VN',
  endpoint: 'history', dateFrom: '2026-01-01', dateTo: '2026-12-17', page: 0, size: 500,
}, location.origin);
```

`kind`: `VN` hoặc `FOREIGN`. `endpoint`: `history` hoặc `current`. Lịch sử cần cả hai ngày hợp lệ, ngày đầu không lớn hơn ngày cuối. Trang bắt đầu từ 0; size 1–1000. Message không hợp lệ bị bỏ qua. `READY` phát khi content script nạp ở `document_start`; web nên gửi `PING` chủ động nếu listener được gắn muộn.

`PING` không mở tab, trả `{ok:true, version, loggedIn}`. `loggedIn` chỉ là true khi có tab cổng và GET `https://api-tbltkbtt.bocongan.gov.vn/client-service/notify/count` từ tab đó với `credentials: 'include'` trả HTTP 200. HTTP 401/403 hoặc trạng thái khác trả loggedIn false; lỗi kết nối/timeout cũng không được coi là đã đăng nhập. Không đọc body của endpoint kiểm tra phiên. `FETCH` mở tab nền nếu cần, ưu tiên tab đã đăng nhập, dùng cookie do trình duyệt quản lý với `credentials: 'include'`, trả `{ok:true, content, totalElements}`. Cơ chế cookie được Lead kiểm chứng trên cổng thật ngày 17/12/2026; localStorage không chứa JWT.

`FETCH` chạy tuần tự và nghỉ ít nhất 1 giây sau khi request trước hoàn tất; thời gian chờ hàng đợi không tính vào hạn 30 giây tải tab + gọi API. HTTP 401/403 trả `NOT_LOGGED_IN`; HTTP lỗi khác trả `PORTAL_ERROR` (status trong `message`, ví dụ `HTTP 500`); quá hạn trả `TIMEOUT`. Không trả body lỗi hoặc exception từ cổng. Dữ liệu bị loại đệ quy các trường `anhCC*`, `image*`, `noiDungXml` ngay trong tab cổng trước khi trả về. Không gọi endpoint tải ảnh riêng.

Tab tiện ích tự mở được ghi nhận trong `storage.session` và đóng sau 2 phút không dùng; tính lại khi extension sử dụng tab, tab được kích hoạt hoặc cập nhật. Không đóng tab có sẵn của người dùng hay tab đã chuyển sang website khác. `chrome.alarms` thực hiện dọn tab kể cả khi service worker đã khởi động lại; Chrome có thể giao alarm chậm khi máy ngủ. Không có lịch đồng bộ nền 60 phút trong extension: trang web phụ trách đồng bộ và gửi dữ liệu về API.

Fetch chạy trong isolated world của tab cổng, theo quy tắc CORS của origin cổng; host permissions không tự bỏ qua CORS của content script. Cổng phải tiếp tục cho phép origin chính nó truy cập API. Xem [Chrome: cross-origin network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) và [vòng đời service worker](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle).

## Kiểm tra

```powershell
npm run lint -w @tpn/kbtt-extension
npm run typecheck -w @tpn/kbtt-extension
npm test -w @tpn/kbtt-extension
npm run build -w @tpn/kbtt-extension
```

Unit test dùng Chrome APIs và dữ liệu giả lập, không gọi cổng thật. Test build dùng origins mẫu; chạy build cuối cùng với `TPN_WEB_ORIGINS` triển khai trước khi cài. Cần nghiệm thu đọc dữ liệu thật trên máy lễ tân với phiên cổng do người dùng tự đăng nhập.

Smoke test: cài Chromium bằng `npx playwright install chromium`, rồi chạy `npm run test:smoke -w @tpn/kbtt-extension`. Lệnh build và nạp tiện ích thật vào Chromium headless, kiểm tra worker/popup/PING không đăng nhập; không gọi cổng thật. Profile thử nghiệm trống nằm trong `tools/kbtt-extension/node_modules/.smoke-profile-*` (git bỏ qua).

### Giao diện popup

Popup rộng 340px, dùng màu thương hiệu `#c84b18`, nền slate và bo góc 8px theo `packages/ui/src/styles/tokens.css`. Font ưu tiên Be Vietnam Pro nếu máy có sẵn, sau đó dùng font hệ thống; không tải font hay tài nguyên bên ngoài. Hai thẻ nguồn có trạng thái đang kiểm tra, đã đăng nhập, chưa đăng nhập và thông báo khi không thể kết nối. Ngôn ngữ mặc định là tiếng Việt; trình duyệt có locale bắt đầu bằng `en` dùng tiếng Anh. Các nút hỗ trợ bàn phím và vòng focus.

Nút **Mở trang Đồng bộ dữ liệu** mở origin đầu tiên trong `TPN_WEB_ORIGINS` + `/residence/portal-sync`. **Mở cổng** và **Mở One Hotel** giữ luồng mở/kích hoạt tab đăng nhập hiện tại. Icon PNG 16/32/48/128 được tạo cục bộ bằng `scripts/icons.mjs` trong mỗi lần build, không thêm dependency hoặc permission.

Để chụp ba trạng thái popup bằng dữ liệu giả lập với Chromium của smoke test:

```powershell
$env:TPN_POPUP_SCREENSHOTS = 'D:\IT\JOB\web\tanphuongnam\.agents\outbox\EXT-03'
npm run test:smoke -w @tpn/kbtt-extension
```

Ảnh tạo ra: `popup-checking.png`, `popup-signed-in.png`, `popup-signed-out.png`. Unit test popup cũng dùng Chromium thật để kiểm tra nội dung, ngôn ngữ, điều hướng, bàn phím và lỗi kết nối.

## One Hotel

Tiện ích cũng đọc đặt phòng từ `http://gialinh.onehotelonline.com` bằng phiên cookie của người dùng. Popup có trạng thái và nút **Mở One Hotel** riêng. Bấm nút để mở hoặc đưa tab One Hotel lên trước rồi tự đăng nhập. Không đọc/lưu cookie, mật khẩu hoặc localStorage; fetch và DOMParser chạy trong isolated world của tab One Hotel với `credentials: 'include'`.

Có thể đổi host khi build bằng `$env:TPN_ONEHOTEL_ORIGIN = 'https://legacy.example.vn'` (một origin HTTP(S) chính xác, không có đường dẫn). Manifest chỉ thêm quyền host này; không thêm content script trên One Hotel. Build lại và Reload extension sau khi thay đổi cấu hình.

Message dùng cùng envelope `source: 'tpn-web'`, `id`, phản hồi `source: 'tpn-kbtt-ext'`, `id`:

```javascript
window.postMessage({ source: 'tpn-web', id: 'oh-ping', type: 'OH_PING' }, location.origin);
window.postMessage({ source: 'tpn-web', id: 'oh-login', type: 'OH_OPEN_LOGIN' }, location.origin);
window.postMessage({ source: 'tpn-web', id: 'oh-fetch', type: 'OH_FETCH',
  dateFrom: '2026-12-17', dateTo: '2028-01-31' }, location.origin);
```

- `OH_PING`: `{ok:true, loggedIn}`. GET RoomState phải có URL cuối không chứa `login` và có `#_Lobby` hoặc `simpletable`. Mở tab nền ở `/vi/LobbyManagement/RoomState` nếu chưa có tab.
- `OH_OPEN_LOGIN`: mở/kích hoạt tab One Hotel và focus cửa sổ, trả `{ok:true}`.
- `OH_FETCH`: ngày ISO hợp lệ, `dateFrom <= dateTo`; trả `{ok:true, bookings}` theo contract `onehotel-sync.ts`. Đọc BookingHistory với XHR header, 500 dòng/trang đến trang ngắn; dò cột theo tên tiêu đề. Đọc grid POST từng cửa sổ 90 ngày tới ngày đi xa nhất; nối phòng lẻ bằng resid, đoàn bằng resgroup, gộp các đêm liền nhau cùng đặt phòng và phòng, giữ metadata ô đầu.
- Chung hàng đợi với KBTT, nghỉ ít nhất 1 giây giữa các request. Hạn 60 giây cho một lượt OH_FETCH gồm tải tab, kiểm tra phiên, tất cả trang và grid; thời gian chờ hàng đợi không tính vào hạn này. Timeout trả lỗi thay vì dữ liệu một phần.
- Lỗi: `NOT_LOGGED_IN`, `PORTAL_ERROR`, `PARSE_ERROR` (thiếu bảng/cột, ngày/tiền/grid sai cấu trúc), `TIMEOUT`. Không trả body lỗi hay thông tin phiên ra web.

`npm test -w @tpn/kbtt-extension` dùng Chromium từ Playwright để chạy DOMParser thật với HTML tổng hợp và tên khách giả. Cài Chromium bằng `npx playwright install chromium` nếu thiếu. Smoke kiểm tra worker/popup, đăng nhập One Hotel giả lập và OH_FETCH qua content script đã build, không gọi nguồn thật. Chưa nghiệm thu phiên One Hotel thật tại máy lễ tân.
