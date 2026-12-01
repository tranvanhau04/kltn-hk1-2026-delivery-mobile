# SmartExpress — Mobile Driver App (React Native / Expo SDK 58)

Ứng dụng di động dành cho **Tài xế giao hàng (DRIVER)** thuộc hệ thống **SmartExpress / SmartDelivery**.

- **Application ID (Android):** `com.smartexpress.deliveryapp`
- **Backend Production API:** `https://kltn-hk1-2026-delivery-backend-production.up.railway.app/api`
- **Thư mục mã nguồn ứng dụng:** [`DeliveryApp/`](./DeliveryApp)
- **Nhóm thực hiện:** Trần Văn Hậu & Tô Hoàng Thành (HK1 2026)

---

## 1. Tính năng chính

- **Quản lý Ca làm việc (Shift):** Mở/đóng ca, đồng bộ trạng thái ca khi mở lại app, tự động kích hoạt GPS nền khi mở ca và **tự tắt GPS nền ngay lập tức khi đóng ca**.
- **Nhận lộ trình VRP & Dẫn đường bản đồ OSM:** Hiển thị danh sách điểm dừng theo đúng thứ tự tối ưu từ Backend, dẫn đường bằng `OSMMapView` ổn định trên Android mà không cần khóa Google Maps trả phí.
- **Xác thực Geofence 100m & Ảnh POD chuẩn AWS S3:** Kiểm tra khoảng cách GPS tại điểm giao, chụp và tự động nén ảnh (`expo-image-manipulator`) trước khi gửi lên Backend kiểm tra Magic Bytes & lưu S3.
- **Hỗ trợ Offline-First an toàn:** Khi mất mạng, ảnh POD và thao tác xác nhận được lưu hàng đợi trong `AsyncStorage` và tự đồng bộ khi có kết nối trở lại (bảo vệ ảnh offline không bị xóa nhầm khi gặp mã lỗi `400`/`404`).
- **Đối soát COD & Ví thu nhập tài xế:** Xem tổng tiền COD cần nộp, cảnh báo chênh lệch COD ngay trên `EndShiftModal`, theo dõi lịch sử ca làm việc và thu nhập minh bạch.

---

## 2. Công nghệ sử dụng

- **React Native 0.88** + **Expo SDK 58** + **TypeScript**
- **React Navigation 7** (Native Stack + Bottom Tabs)
- **Expo Location & Task Manager** (GPS nền & Geofence)
- **Expo Camera / Image Picker / Image Manipulator** (Chụp & nén ảnh POD)
- **Expo SecureStore & AsyncStorage + NetInfo** (Lưu JWT bảo mật & hàng đợi Offline)
- **Socket.IO Client** (Nhận thông báo phân tuyến mới & phát tọa độ GPS real-time)

---

## 3. Hướng dẫn cài đặt & chạy cục bộ

```bash
git clone https://github.com/tranvanhau04/kltn-hk1-2026-delivery-mobile.git
cd kltn-hk1-2026-delivery-mobile/DeliveryApp
npm install
```

### Kiểm tra cấu hình Expo
```bash
npx expo-doctor
```

### Chạy trên máy ảo / thiết bị Android cục bộ
```bash
npx expo start
# Hoặc build native cục bộ
npm run android
```

---

## 4. Build file Android APK Production bằng Expo EAS

Dự án đã cấu hình sẵn `DeliveryApp/eas.json` (profile `preview` xuất `.apk`), `DeliveryApp/app.json` (`expo-build-properties` + bộ ProGuard rules chống lỗi R8 xóa `androidx.work.impl.WorkDatabase`) và `.easignore` ở thư mục gốc repo để EAS Cloud chạy `expo prebuild` sạch sẽ.

```bash
cd DeliveryApp
npx eas-cli login
npx eas-cli build -p android --profile preview
```
Sau khi EAS Build hoàn tất, tải file `.apk` trực tiếp từ link EAS dashboard và cài đặt lên điện thoại Android để chạy demo kết nối Railway Production.

---

## 5. Tài khoản Demo Tài xế

| Vai trò | Email | Mật khẩu mặc định |
| :--- | :--- | :--- |
| **DRIVER** | `driver01@smartexpress.vn` | `123456` |
