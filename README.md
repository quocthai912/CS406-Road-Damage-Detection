<p align="center">
  <img src="./app/frontend/public/horizontal-light.svg#gh-light-mode-only" width="320" alt="RoadVision">
</p>

<h1 align="center">Road Damage Detection - Phát Hiện Hư Hỏng Mặt Đường</h1>

<p align="center">
  <strong>RoadVision</strong> · <em>See Beyond the Surface.</em><br>
  CS406 - Xử Lý Ảnh Và Ứng Dụng - Trường Đại Học Công Nghệ Thông Tin, Đại Học Quốc Gia TP.HCM (UIT)
</p>

<p align="center">
  <img alt="Python" src="https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white">
  <img alt="PyTorch" src="https://img.shields.io/badge/PyTorch-EE4C2C?style=flat-square&logo=pytorch&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-00796B?style=flat-square&logo=fastapi&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-20232A?style=flat-square&logo=react">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white">
</p>

Đồ án khảo sát khả năng định vị và phân loại hư hỏng mặt đường trên **RDD2022**. Trên cùng tập kiểm thử 5 lớp gồm 5.758 ảnh, **YOLOv5su + Coordinate Attention** đạt **62,09% mAP@50**, cao hơn YOLOv5su cơ sở 2,12 điểm phần trăm.

RoadVision đưa mô hình này vào quy trình phân tích ảnh và video cục bộ. Người dùng có thể đối chiếu dự đoán với ảnh gốc, xem từng khung hình có hư hỏng và xuất kết quả để kiểm tra lại.

![Trang tổng quan RoadVision với hai chế độ phân tích và sáu ảnh mẫu](./docs/images/roadvision_overview.png)

## Mục lục

1. [Phát biểu bài toán](#1-phát-biểu-bài-toán)
2. [Bộ dữ liệu](#2-bộ-dữ-liệu)
   - [2.1. Hệ nhãn](#21-hệ-nhãn)
   - [2.2. Chuẩn bị dữ liệu 5 lớp](#22-chuẩn-bị-dữ-liệu-5-lớp)
3. [Phương pháp nghiên cứu](#3-phương-pháp-nghiên-cứu)
   - [3.1. Các mô hình cơ sở](#31-các-mô-hình-cơ-sở)
   - [3.2. Tích hợp Coordinate Attention](#32-tích-hợp-coordinate-attention)
4. [Kết quả thực nghiệm](#4-kết-quả-thực-nghiệm)
   - [4.1. So sánh trên bài toán 5 lớp](#41-so-sánh-trên-bài-toán-5-lớp)
   - [4.2. Chi tiết trên tập kiểm thử](#42-chi-tiết-trên-tập-kiểm-thử)
5. [Ứng dụng RoadVision](#5-ứng-dụng-roadvision)
   - [5.1. Kiến trúc hệ thống](#51-kiến-trúc-hệ-thống)
   - [5.2. Trang tổng quan](#52-trang-tổng-quan)
   - [5.3. Phân tích hình ảnh](#53-phân-tích-hình-ảnh)
   - [5.4. Phân tích video](#54-phân-tích-video)
   - [5.5. Lịch sử phân tích](#55-lịch-sử-phân-tích)
6. [Cài đặt và sử dụng](#6-cài-đặt-và-sử-dụng)
   - [6.1. Lấy mã nguồn và kiểm tra trọng số](#61-lấy-mã-nguồn-và-kiểm-tra-trọng-số)
   - [6.2. Tạo môi trường backend và chọn PyTorch](#62-tạo-môi-trường-backend-và-chọn-pytorch)
   - [6.3. Cài các gói còn lại](#63-cài-các-gói-còn-lại)
   - [6.4. Khởi động ứng dụng](#64-khởi-động-ứng-dụng)
7. [Tái lập thực nghiệm](#7-tái-lập-thực-nghiệm)
   - [7.1. Các bước cần chuẩn bị trước khi chạy](#71-các-bước-cần-chuẩn-bị-trước-khi-chạy)
8. [Cấu trúc kho mã nguồn](#8-cấu-trúc-kho-mã-nguồn)
9. [Hạn chế và hướng phát triển](#9-hạn-chế-và-hướng-phát-triển)
10. [Tài liệu tham khảo và giấy phép](#10-tài-liệu-tham-khảo-và-giấy-phép)
    - [10.1. Tài liệu tham khảo](#101-tài-liệu-tham-khảo)
    - [10.2. Giấy phép](#102-giấy-phép)

## 1. Phát biểu bài toán

Khi rà soát video khảo sát đường, người kiểm tra phải tìm những đoạn có dấu hiệu bất thường rồi xác định vị trí cần xem kỹ. Vết nứt mảnh có thể chỉ hiện rõ trong vài khung hình. Bóng đổ, vạch sơn và các mối nối mặt đường cũng dễ bị nhầm với hư hỏng.

Đồ án mô hình hóa nhiệm vụ này dưới dạng **phát hiện đối tượng** (Object Detection). Với một ảnh hoặc từng khung hình video, mô hình trả về từ 0 đến nhiều dự đoán. Mỗi dự đoán gồm một khung bao (bounding box), lớp hư hỏng và điểm tin cậy (confidence). Tọa độ hai góc đối diện của khung được quy đổi về pixel trên ảnh đã chuẩn hóa hướng.

Kết quả giúp người xem khoanh vùng để kiểm tra. Điểm tin cậy gắn với từng dự đoán, không biểu thị độ chính xác chung của mô hình hay mức độ nghiêm trọng của hư hỏng.

## 2. Bộ dữ liệu

[RDD2022](https://doi.org/10.6084/m9.figshare.21431547.v1) gồm 47.420 ảnh đường bộ từ Nhật Bản, Ấn Độ, Cộng hòa Séc, Na Uy, Hoa Kỳ và Trung Quốc. Bốn loại hư hỏng chính trong bộ dữ liệu gốc là nứt dọc, nứt ngang, nứt lưới và ổ gà.

Đồ án sử dụng bản [RDD 2022 trên Kaggle](https://www.kaggle.com/datasets/aliabdelmenam/rdd-2022). Thư mục `RDD_SPLIT` có sẵn 38.385 ảnh chia thành ba tập và nhãn YOLO với **5 lớp**. Các số liệu dưới đây chỉ áp dụng cho phiên bản này.

### 2.1. Hệ nhãn

Thứ tự trong [cấu hình RoadVision](./app/model.json) khớp với checkpoint triển khai.

|  ID | Tên lớp            | Mã RDD | Ý nghĩa                  |
| --: | ------------------ | :----: | ------------------------ |
|   0 | Longitudinal crack |  D00   | Nứt dọc                  |
|   1 | Transverse crack   |  D10   | Nứt ngang                |
|   2 | Alligator crack    |  D20   | Nứt lưới (nứt da cá sấu) |
|   3 | Other corruption   |   -    | Các hư hỏng khác         |
|   4 | Pothole            |  D40   | Ổ gà                     |

[Khảo sát dữ liệu](./notebooks/01_eda_rdd2022.ipynb) ghi nhận 10.705 khung thuộc lớp _Other corruption_, bao gồm cả vạch sơn mờ, nắp cống và vết vá. Nhóm này thiếu đồng nhất và không có một mã RDD duy nhất được xác nhận. Nhánh **4 lớp** loại nhóm này để khảo sát bốn loại chuẩn, đồng thời chuyển ID của _Pothole_ từ 4 về 3. Nhánh **5 lớp** giữ hệ nhãn Kaggle để so sánh các mô hình và triển khai RoadVision. _Clear road_ là ảnh mẫu đối chứng.

### 2.2. Chuẩn bị dữ liệu 5 lớp

[Notebook 04](./notebooks/04_data_preparation_5cls.ipynb) giữ cách chia tập có sẵn, kiểm tra khả năng đọc ảnh, các cặp ảnh và nhãn, ID lớp và biên khung bao. Quy trình dùng SHA-256 để tìm ảnh trùng hoàn toàn, ưu tiên giữ tập kiểm thử rồi đến tập xác thực. Hai ảnh bị loại khỏi tập huấn luyện. Các cặp gần giống theo pHash chỉ là ứng viên để kiểm tra thêm.

| Tập           | Số ảnh sau xử lý | Ảnh có nhãn đối tượng |    Ảnh nền |
| ------------- | ---------------: | --------------------: | ---------: |
| Huấn luyện    |           26.867 |                18.770 |      8.097 |
| Xác thực      |            5.758 |                 3.921 |      1.837 |
| Kiểm thử      |            5.758 |                 3.968 |      1.790 |
| **Tổng cộng** |       **38.383** |            **26.659** | **11.724** |

Ảnh có tệp nhãn rỗng được giữ làm ảnh nền. Khi cho phép sai số làm tròn tọa độ chuẩn hóa đến `1e-4`, bước kiểm tra vẫn ghi nhận một ảnh có khung vượt dung sai, nằm ngoài tập kiểm thử.

## 3. Phương pháp nghiên cứu

### 3.1. Các mô hình cơ sở

**YOLOv5su** là mô hình cơ sở có đầu phát hiện không dùng khung neo (anchor-free). **YOLO11s** cung cấp một kiến trúc đối chiếu có quy mô gần tương đương. Trên nhánh 5 lớp, hai mô hình lần lượt có khoảng 9,12 và 9,43 triệu tham số. Biến thể **YOLOv5su + CoordAtt** có khoảng 9,16 triệu tham số.

### 3.2. Tích hợp Coordinate Attention

Một vết nứt có thể kéo dài theo một hướng nhưng chỉ chiếm vài pixel theo hướng còn lại. Để giữ thông tin vị trí khi tính trọng số theo kênh, Coordinate Attention lấy trung bình riêng theo chiều rộng và chiều cao. Hai dãy đặc trưng đi qua một phép biến đổi chung rồi tách thành hai nhánh. Mỗi nhánh tạo một bản đồ trọng số bằng sigmoid. Mô-đun nhân cả hai bản đồ với đặc trưng đầu vào.

Trong [notebook 08](./notebooks/08_yolov5su_coordatt_5cls.ipynb), mã tích hợp đọc các chỉ số đầu vào của lớp `Detect` và bọc từng khối tương ứng bằng `AttnWrappedBlock`. Mỗi khối chạy phép biến đổi gốc rồi áp dụng CoordAtt. Sơ đồ rút gọn dưới đây chỉ thể hiện ba đường truyền vào đầu phát hiện.

```mermaid
flowchart LR
    N["YOLOv5su · Backbone và Neck"] --> P3["P3"] --> A3["CoordAtt"] --> D["Detect · 5 lớp"]
    N --> P4["P4"] --> A4["CoordAtt"] --> D
    N --> P5["P5"] --> A5["CoordAtt"] --> D
```

[Mã nạp mô hình](./app/backend/custom_attn.py) định nghĩa lại các khối tùy chỉnh để đọc checkpoint. Khi triển khai, RoadVision dùng đầu vào 640 × 640 pixel và giữ tỷ lệ ảnh bằng cách đệm biên.

## 4. Kết quả thực nghiệm

### 4.1. So sánh trên bài toán 5 lớp

Các bảng sử dụng kết quả đánh giá lại checkpoint trên tập xác thực và kết quả trên tập kiểm thử. YOLO11s dùng cấu hình không áp dụng Mosaic (`exp1_yolo11_A_nomosaic`) có đủ số liệu trên cả hai tập.

| Mô hình             | mAP@50 - Xác thực | mAP@50 - Kiểm thử |
| ------------------- | ----------------: | ----------------: |
| YOLOv5su            |            60,34% |            59,97% |
| YOLO11s             |            61,15% |            61,13% |
| YOLOv5su + CoordAtt |        **62,60%** |        **62,09%** |

### 4.2. Chi tiết trên tập kiểm thử

| Mô hình             |  Precision |     Recall |     mAP@50 |  mAP@50:95 |
| ------------------- | ---------: | ---------: | ---------: | ---------: |
| YOLOv5su            |     63,94% |     56,92% |     59,97% |     31,33% |
| YOLO11s             |     64,46% | **58,76%** |     61,13% |     32,49% |
| YOLOv5su + CoordAtt | **65,26%** |     58,00% | **62,09%** | **32,97%** |

- **Precision** đo tỷ lệ dự đoán đúng trong số các dự đoán. **Recall** đo tỷ lệ đối tượng có nhãn được phát hiện đúng.
- **IoU** là diện tích giao chia cho diện tích hợp của hai khung. **mAP@50** lấy trung bình AP của các lớp ở ngưỡng IoU 0,50. AP tổng hợp đường cong Precision-Recall khi thay đổi ngưỡng tin cậy.
- **mAP@50:95** lấy trung bình trên 10 ngưỡng IoU từ 0,50 đến 0,95 với bước 0,05, qua đó đánh giá cả khả năng định vị khung chính xác.

Trên tập kiểm thử, YOLOv5su + CoordAtt đạt mAP@50 cao hơn YOLOv5su **2,12 điểm phần trăm** và YOLO11s **0,96 điểm phần trăm**. RoadVision chọn mô hình này vì đạt cả hai giá trị mAP cao nhất trong ba cấu hình. YOLO11s có Recall cao hơn 0,76 điểm phần trăm, một điểm đáng cân nhắc khi ưu tiên hạn chế bỏ sót.

Các chênh lệch phản ánh những lần chạy đã ghi nhận. Cấu hình huấn luyện khác nhau nên chưa thể quy toàn bộ chênh lệch cho CoordAtt. [Kết quả 4 lớp](./experiments/) được lưu riêng vì thay đổi hệ nhãn cũng làm thay đổi cách tính mAP.

<details>
<summary>Nguồn số liệu và cách đọc các ngưỡng đánh giá</summary>

- Hai mô hình cơ sở dùng bảng tổng hợp trong [notebook 06](./notebooks/06_validate_baselines_5cls.ipynb) và các dòng `TEST` trong [notebook 07](./notebooks/07_test_baselines_5cls.ipynb).
- Với CoordAtt, metadata của checkpoint ghi `metrics/mAP50(B) = 0.61295` (61,295%). Bảng trên dùng kết quả xác thực lại từ [notebook 08](./notebooks/08_yolov5su_coordatt_5cls.ipynb) và dòng `Standard (conf=0.001 / Max-F1)` từ [notebook 09](./notebooks/09_test_yolov5su_coordatt_5cls.ipynb).
- Ngưỡng thấp `conf=0.001` cho phép khảo sát đường cong Precision-Recall. RoadVision mặc định hiển thị dự đoán từ 22,12% theo ngưỡng tối ưu F1 trên tập xác thực. Dòng `Val-Locked Conf` trong notebook 09 dùng lại mAP của lần đánh giá chuẩn.

</details>

## 5. Ứng dụng RoadVision

### 5.1. Kiến trúc hệ thống

RoadVision chạy trên máy người dùng. Trình duyệt đảm nhiệm tương tác và hiển thị. Backend quản lý mô hình, điều phối tác vụ và giữ dữ liệu để có thể mở lại kết quả mà không cần suy luận lần nữa.

```mermaid
flowchart TD
    UI["Trình duyệt · React"] <-->|HTTP và SSE| API["FastAPI"]
    API --> W["Worker · YOLOv5su + CoordAtt"]
    W --> R["Khung bao và thống kê"]
    R --> H["Lịch sử phiên · RAM và tệp tạm"]
    API <-->|Đọc và quản lý| H
    H --> V["Xuất tại máy chủ · MP4 và CSV video"]
    UI --> F["Xuất tại trình duyệt · PNG, CSV ảnh và PDF"]
```

| Thành phần    | Công nghệ và vai trò                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Giao diện     | React, TypeScript, React Router, Vite và Tailwind CSS. Biểu tượng từ Lucide React, popover tùy biến từ shadcn/ui và Radix UI. |
| API           | FastAPI và Uvicorn. Tiến độ video được truyền qua Server-Sent Events (SSE), có thể truy vấn lại trạng thái theo ID.           |
| Suy luận      | PyTorch và Ultralytics. Ảnh và từng khung hình video dùng chung một worker để tuần tự hóa truy cập mô hình.                   |
| Xử lý và xuất | Pillow xử lý ảnh, PyAV giải mã và mã hóa video. Canvas vẽ lớp chú thích trong trình duyệt, jsPDF tạo báo cáo.                 |

Khi khởi động, [backend](./app/backend/runtime.py) nạp trọng số, kiểm tra thứ tự nhãn và sự hiện diện của CoordAtt, sau đó chạy thử với `road.png`. Hệ thống ưu tiên CUDA và chuyển sang CPU nếu CUDA không khả dụng hoặc lần chạy thử trên GPU thất bại. Nhấn vào chỉ báo trạng thái mô hình trên thanh điều hướng để xem thiết bị thực tế.

![Thông tin mô hình RoadVision, số lớp, kích thước đầu vào và thiết bị suy luận](./docs/images/roadvision_model_info.png)

### 5.2. Trang tổng quan

Từ **Overview**, chọn phân tích ảnh, phân tích video hoặc một trong sáu ảnh mẫu. Chọn ảnh mẫu sẽ mở bản xem trước để người dùng kiểm tra ảnh và điều chỉnh tham số trước khi nhấn **Analyze image**.

### 5.3. Phân tích hình ảnh

Tải một ảnh JPEG, PNG hoặc WebP. **Confidence** đặt mức tin cậy tối thiểu, còn **IoU** điều chỉnh việc loại các khung chồng lấn khi hậu xử lý. Giá trị mặc định lần lượt là 22,12% và 0,60.

Sau khi phân tích, dùng **Compare** để đối chiếu ảnh gốc với kết quả, lọc theo lớp hoặc chọn một khung để xem vùng ảnh tương ứng. Có thể phóng to, thu nhỏ, xem toàn màn hình và xuất ảnh có chú thích **PNG**, bảng **CSV** hoặc báo cáo **PDF**.

![Phân tích ảnh với khung bao, độ tin cậy, bộ lọc lớp và danh sách phát hiện](./docs/images/roadvision_image_analysis.png)

### 5.4. Phân tích video

Tải một video MP4, MOV hoặc WebM có codec được hỗ trợ, xem trước và thiết lập ngưỡng. Khi nhấn **Analyze video**, hệ thống xử lý lần lượt các khung hình. Người dùng có thể theo dõi tiến độ, hủy tác vụ hoặc chuyển trang rồi quay lại.

Khi xem lại, các mốc trên thanh thời gian giúp tìm khung hình có phát hiện. Có thể tạm dừng, chuyển từng khung, kiểm tra từng dự đoán và xuất **MP4** có chú thích, **CSV** hoặc **PDF**. Nếu không xử lý được âm thanh, ứng dụng cảnh báo bản xem trước và video xuất sẽ không có tiếng.

![Trình phát kết quả video với các mốc phát hiện, thống kê theo lớp và chi tiết khung hình](./docs/images/roadvision_video_analysis.png)

**Cách đọc thống kê.** Nếu một ổ gà được phát hiện trong 10 khung hình liên tiếp, nó đóng góp 10 lượt phát hiện. Mỗi lớp chỉ được tính một lần trong mỗi khung hình có lớp đó. Do chưa theo dõi đối tượng qua các khung hình, tổng số khung bao không cho biết số hư hỏng vật lý riêng biệt.

### 5.5. Lịch sử phân tích

**History** lưu mỗi lần phân tích thành công, kể cả khi không có phát hiện. Có thể tìm theo tên tệp, lọc ảnh hoặc video, sắp xếp, mở lại, tải kết quả, xóa từng bản ghi hoặc xóa toàn phiên. Phân tích lại tạo bản ghi mới. Xem lại và xuất tệp dùng dữ liệu đã lưu.

![Lịch sử phân tích ảnh và video với tìm kiếm, bộ lọc và thao tác trên từng bản ghi](./docs/images/roadvision_history.png)

> Bộ lọc hiển thị không giới hạn nội dung xuất. Tệp tải từ cả ba màn hình kết quả đều bao gồm toàn bộ lớp đã phát hiện. Lịch sử tồn tại qua lần tải lại trang nhưng mất khi khởi động lại backend. Hãy tải các kết quả cần giữ trước khi dừng máy chủ.

## 6. Cài đặt và sử dụng

Hướng dẫn dành cho Windows 11 và PowerShell. Cần Git, Python có `venv` và `pip`, Node.js kèm npm và trình duyệt hiện đại. Cấu hình đã dùng gồm Python 3.12, Node.js 24, PyTorch 2.11.0+cu130, Ultralytics 8.4.262 và NVIDIA GeForce RTX 4050 Laptop GPU. Đây là cấu hình tham khảo. Có thể chạy bằng CPU.

Cần kết nối mạng để clone và tải các gói phụ thuộc. Sau khi cài đặt, ứng dụng xử lý ảnh và video cục bộ với trọng số trong repository. Không cần tải RDD2022 hoặc huấn luyện lại.

### 6.1. Lấy mã nguồn và kiểm tra trọng số

```powershell
git clone https://github.com/quocthai912/CS406-Road-Damage-Detection.git
Set-Location CS406-Road-Damage-Detection
Get-Item .\weights\yolov5su_coordatt_5cls.pt | Select-Object Name, Length
python --version
node --version
npm.cmd --version
```

Checkpoint đi kèm có kích thước 18.614.444 byte. Các bước sau giả định `python` trên PATH trỏ đến Python 3.12. Nếu dùng Python Launcher, có thể thay `python` bằng `py -3.12` khi tạo môi trường.

### 6.2. Tạo môi trường backend và chọn PyTorch

```powershell
Set-Location app/backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
```

Chọn **một** trong hai lệnh theo [bảng phiên bản PyTorch](https://pytorch.org/get-started/previous-versions/).

**GPU NVIDIA với trình điều khiển tương thích CUDA 13.0**

```powershell
.\.venv\Scripts\python.exe -m pip install torch==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cu130
```

**CPU**

```powershell
.\.venv\Scripts\python.exe -m pip install torch==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cpu
```

### 6.3. Cài các gói còn lại

Tiếp tục trong `app/backend`. [requirements.txt](./app/backend/requirements.txt) không ghim lại `torch` hay `torchvision`. Backend dùng PyAV với thư viện FFmpeg đi kèm bản wheel, không gọi trực tiếp chương trình dòng lệnh `ffmpeg`. Lệnh kiểm tra dưới đây cũng thử mở bộ mã hóa H.264.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -c "import torch, av; print(torch.__version__, 'CUDA:', torch.cuda.is_available()); print(av.Codec('libx264', 'w').name)"
Set-Location ../frontend
npm.cmd ci
Set-Location ../..
```

### 6.4. Khởi động ứng dụng

Mở hai cửa sổ PowerShell, mỗi cửa sổ bắt đầu ở thư mục gốc của repository.

**Cửa sổ 1 - Backend**

```powershell
Set-Location app/backend
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

**Cửa sổ 2 - Frontend**

```powershell
Set-Location app/frontend
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Mở [RoadVision](http://127.0.0.1:5173), chờ **Model ready**, chọn một ảnh mẫu rồi nhấn **Analyze image**. Vite chuyển các yêu cầu `/api` đến cổng 8000. Để kiểm tra trực tiếp từ một cửa sổ PowerShell khác, chạy lệnh sau.

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/model/status
```

`state` chuyển từ `loading` sang `ready` khi khởi tạo thành công. Kiểm tra `device` để biết thiết bị được dùng. Nếu nhận `error`, xem nhật ký cửa sổ 1 và kiểm tra lại trọng số cùng môi trường Python. Dừng từng máy chủ bằng **Ctrl+C**.

<details>
<summary>Chạy kiểm thử backend, kiểm tra kiểu, build và Playwright</summary>

Từ thư mục gốc sau khi cài đặt, chạy các lệnh sau. Playwright dùng Google Chrome đã cài trên máy và khởi động phiên kiểm thử riêng trên cổng 5174 và 8014. Cần để trống hai cổng này. Một số bài kiểm thử có thao tác xóa lịch sử trong phiên riêng đó.

```powershell
Set-Location app/backend
.\.venv\Scripts\python.exe -m unittest discover -v
Set-Location ../frontend
npm.cmd run build
npm.cmd test -- --workers=2 --reporter=line
```

Script `build` chạy kiểm tra kiểu TypeScript trước khi biên dịch bằng Vite. Có thể chạy riêng `npm.cmd run typecheck` trong `app/frontend`.

</details>

## 7. Tái lập thực nghiệm

Các notebook sử dụng môi trường Kaggle. Gắn [bộ dữ liệu Kaggle](https://www.kaggle.com/datasets/aliabdelmenam/rdd-2022) qua **Add Input**, kiểm tra `RDD_SPLIT/{train,val,test}/{images,labels}` trong `/kaggle/input` và bật GPU cho các ô yêu cầu CUDA. Cho phép truy cập mạng nếu cần tải thư viện hoặc trọng số khởi tạo. Lưu đầu ra trong `/kaggle/working` và gắn lại ở phiên kế tiếp.

| Notebook                                                                    | Vai trò                                                  | Đầu vào hoặc đầu ra cần lưu ý                                                                     |
| --------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [01 · Khảo sát RDD2022](./notebooks/01_eda_rdd2022.ipynb)                   | Khảo sát phân bố lớp, ảnh nền, nhãn và ảnh trùng         | Đọc dữ liệu gốc, xem xét ảnh hưởng khi bỏ lớp 3.                                                  |
| [02 · YOLOv5su, 4 lớp](./notebooks/02_yolov5su_4cls.ipynb)                  | Chuyển nhãn, huấn luyện và đánh giá                      | Khởi tạo từ `yolov5su.pt`.                                                                        |
| [03 · YOLO11s, 4 lớp](./notebooks/03_yolo11s_4cls.ipynb)                    | Chạy nhánh đối chiếu 4 lớp                               | Khởi tạo từ `yolo11s.pt`.                                                                         |
| [04 · Chuẩn bị dữ liệu 5 lớp](./notebooks/04_data_preparation_5cls.ipynb)   | Kiểm tra nhãn, loại ảnh trùng, tạo danh sách ảnh         | Lưu `clean_rdd` cùng `rdd_clean.yaml` và danh sách từng tập.                                      |
| [05 · Huấn luyện mô hình cơ sở](./notebooks/05_train_baseline_5cls.ipynb)   | Tạo hoặc khôi phục dữ liệu chạy và checkpoint            | Lưu `runtime_rdd` và `rdd_experiments`.                                                           |
| [06 · Xác thực mô hình cơ sở](./notebooks/06_validate_baselines_5cls.ipynb) | Khôi phục danh sách ảnh và đánh giá từng `best.pt`       | Gắn dữ liệu gốc, `runtime_rdd` và kết quả huấn luyện.                                             |
| [07 · Kiểm thử mô hình cơ sở](./notebooks/07_test_baselines_5cls.ipynb)     | Đánh giá các checkpoint trên cả tập xác thực và kiểm thử | Đọc `RDD_SPLIT` và `rdd_experiments`, xuất `report_artifacts.zip`.                                |
| [08 · YOLOv5su + CoordAtt](./notebooks/08_yolov5su_coordatt_5cls.ipynb)     | Định nghĩa mô-đun, tích hợp vào mô hình và xác thực      | Cần dữ liệu gốc, `runtime_rdd` hoặc `clean_rdd` và đầu ra thí nghiệm khi khôi phục.               |
| [09 · Kiểm thử CoordAtt](./notebooks/09_test_yolov5su_coordatt_5cls.ipynb)  | Đánh giá chuẩn và chạy thêm với ngưỡng đã chọn           | Tìm `expH1_yolov5su_coordatt/weights/best.pt` và `custom_attn.py`, xuất `expH1_test_results.csv`. |

### 7.1. Các bước cần chuẩn bị trước khi chạy

1. **Chọn nhánh.** Notebook 02 và 03 độc lập với nhánh 5 lớp. Với 5 lớp, bắt đầu từ 04. Dùng cùng danh sách chia tập cho các mô hình cần so sánh. Notebook 07 dựng lại đường dẫn từ dữ liệu gốc nên log liệt kê 26.869 ảnh huấn luyện. Hai tập được đánh giá vẫn có 5.758 ảnh mỗi tập.
2. **Phân biệt huấn luyện mới và tiếp tục huấn luyện.** Một số khối mã trong 05, 06 và 08 đang được chú thích. Ô cuối của 05 tiếp tục từ `exp1_yolo11_A_nomosaic/weights/last.pt`. Để chạy mới, cần khôi phục các khối chuẩn bị và huấn luyện phù hợp, kiểm tra đường dẫn và bỏ qua ô tiếp tục nếu chưa có checkpoint.
3. **Giữ đủ đầu ra.** Mã xác thực đang bật trong 08 tìm thí nghiệm đã lưu. Nên giữ `args.yaml`, `results.csv`, `weights/best.pt`, `weights/last.pt` và `custom_attn.py`. Đầu ra ghi 65 epoch trong cấu hình nhưng nhật ký có 92 epoch. Cần kiểm tra lịch sử chạy trước khi đặt số epoch cho lần huấn luyện mới.
4. **Kiểm tra môi trường.** Các log 06, 07, 08 và 09 lần lượt ghi Ultralytics 8.4.224, 8.4.220, 8.4.251 và 8.4.262. Các ô cài đặt không cố định tất cả phiên bản. Khi đối chiếu, ghi lại phiên bản, checkpoint, tập dữ liệu và tham số đánh giá của từng lần chạy.

Repository cung cấp [trọng số triển khai](./weights/yolov5su_coordatt_5cls.pt) và [định nghĩa CoordAtt](./app/backend/custom_attn.py). Để dùng chúng với notebook 09, cần điều chỉnh hàm tìm tệp hoặc gắn đầu vào theo đúng tên và cấu trúc mà notebook yêu cầu. Bản clone không bao gồm các checkpoint cơ sở 5 lớp hay toàn bộ đầu ra trung gian Kaggle.

## 8. Cấu trúc kho mã nguồn

```text
CS406-Road-Damage-Detection/
├── app/
│   ├── backend/       # API, suy luận, xử lý video, lịch sử và kiểm thử
│   ├── frontend/      # Giao diện, ảnh mẫu và kiểm thử Playwright
│   └── model.json     # Tên mô hình, kích thước đầu vào và thứ tự lớp
├── configs/           # Cấu hình dữ liệu 4 lớp
├── docs/images/       # Ảnh chụp RoadVision
├── experiments/       # Cấu hình, chỉ số và biểu đồ thực nghiệm 4 lớp
├── notebooks/         # Khảo sát, chuẩn bị dữ liệu, huấn luyện và đánh giá
├── weights/           # Checkpoint YOLOv5su + CoordAtt 5 lớp
├── LICENSE
└── README.md
```

## 9. Hạn chế và hướng phát triển

- **Khả năng tổng quát hóa.** Vết nứt nhỏ, ánh sáng yếu và góc quay khác dữ liệu huấn luyện có thể gây bỏ sót. Cần đánh giá trên tập ảnh đường bộ độc lập tại Việt Nam và phân tích lỗi theo điều kiện ghi hình.
- **Độ nhất quán của nhãn.** Lớp _Other corruption_ bao gồm nhiều dạng bề mặt. Một hướng nghiên cứu là chuẩn hóa tiêu chí gán nhãn và đo lại kết quả theo từng lớp.
- **Thống kê video.** Có thể bổ sung theo dõi đối tượng qua nhiều khung hình và đánh giá lỗi đếm lặp trên các đoạn đường được gán nhãn theo thời gian.

## 10. Tài liệu tham khảo và giấy phép

### 10.1. Tài liệu tham khảo

1. [RDD2022: A multi-national image dataset for automatic road damage detection](https://doi.org/10.1002/gdj3.260). _Geoscience Data Journal_, công bố trực tuyến năm 2024.
2. [RDD2022 - The multi-national Road Damage Dataset released through CRDDC'2022](https://doi.org/10.6084/m9.figshare.21431547.v1). Figshare, phiên bản 1.
3. [RDD 2022](https://www.kaggle.com/datasets/aliabdelmenam/rdd-2022). Kaggle, bản dữ liệu có thư mục `RDD_SPLIT`.
4. Ultralytics. [YOLOv5 và YOLOv5u](https://docs.ultralytics.com/models/yolov5/) và [YOLO11](https://docs.ultralytics.com/models/yolo11/).
5. [Coordinate Attention for Efficient Mobile Network Design](https://openaccess.thecvf.com/content/CVPR2021/papers/Hou_Coordinate_Attention_for_Efficient_Mobile_Network_Design_CVPR_2021_paper.pdf). _IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR)_, 2021.

### 10.2. Giấy phép

Dự án được phát hành theo [giấy phép MIT](./LICENSE). Bản quyền © 2026 Tô Quốc Thái.

Bộ dữ liệu, trọng số mô hình và tài nguyên của bên thứ ba có thể có điều khoản sử dụng riêng. Vui lòng kiểm tra các điều khoản tương ứng trước khi sử dụng lại.
