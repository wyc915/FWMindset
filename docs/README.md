# 韌體工程師必備知識庫

> 給**軟體工程師轉職韌體**的完整學習地圖：從數字系統、電子學、嵌入式 C、組合語言，到 RTOS、控制、嵌入式 Linux、BMC、IoT、量產、資安、功能安全與面試題庫。

## 閱讀方式

- 難度：🟢 基礎（入門必懂）｜🟡 進階（能獨立負責）｜🔴 高階（產品與架構決策）
- 每章結構：**一句話 → 本章目標 / 先備 / 預估時間 → 核心觀念 → 對照你的軟體經驗 → 動手練習 → 面試常問（解答可摺疊）→ 過時技術 → 本章回顧**
- 建議讀法：先讀觀念 → 做「動手練習」→ **先自己回答面試題再點開解答**
- 動手練習標示【PC】只需電腦、【板】需要開發板（建議 STM32 Nucleo-F446RE、Raspberry Pi Pico 2、ESP32）

## 章節目錄

| # | 章節 | 重點 |
|---|---|---|
| 01 | [數字系統與資料表示](01-number-systems.md) | 進位轉換、二補數、端序、浮點與定點 |
| 02 | [基本電子學（韌體工程師夠用版）](02-electronics-basics.md) | 看懂電路圖、上拉下拉、推挽與開汲極 |
| 03 | [計算機組織與 MCU 架構](03-computer-architecture.md) | 記憶體映射 I/O、Cortex-M、Flash、Cache |
| 04 | [嵌入式 C 語言（一）：基礎](04-embedded-c.md) | 型別、volatile/const/static、指標、記憶體佈局 |
| 05 | [嵌入式 C 語言（二）：進階與陷阱](05-embedded-c-advanced.md) | 結構對齊、巨集、整數提升、未定義行為 |
| 06 | [位元運算實務](06-bit-manipulation.md) | 暫存器操作與高頻位元面試題 |
| 07 | [建置流程、連結器與記憶體管理](07-build-memory.md) | Linker Script、.data/.bss、堆疊溢位 |
| 08 | [組合語言與反組譯：看懂編譯器產生的程式碼](08-assembly.md) | 讀懂 Thumb-2、AAPCS、從 HardFault 找根因 |
| 09 | [開機流程與 Bootloader](09-boot-bootloader.md) | 向量表、啟動程式、A/B 更新、MCUboot |
| 10 | [基本周邊：GPIO、計時器、PWM、ADC、看門狗](10-peripherals.md) | GPIO、計時器、PWM、ADC、看門狗 |
| 11 | [實戰：從零點亮 LED 與讀懂 Datasheet](11-bare-metal-blinky.md) | 只靠 Reference Manual 從零點亮 LED |
| 12 | [中斷、例外與並行安全](12-interrupts.md) | NVIC、ISR 守則、競爭條件、HardFault |
| 13 | [DMA 與資料緩衝設計](13-dma-buffers.md) | DMA、環形緩衝區、雙緩衝 |
| 14 | [有線通訊介面與協定設計](14-communication-interfaces.md) | UART、I²C、SPI、CAN、CRC |
| 15 | [控制與訊號處理：濾波、PID 與定點運算](15-control-dsp.md) | 數位濾波、PID、定點數 DSP |
| 16 | [RTOS 即時作業系統](16-rtos.md) | 排程、同步、優先權反轉、FreeRTOS、Zephyr |
| 17 | [效能調校與多核 MCU](17-multicore-performance.md) | 量測與最佳化、AMP/SMP、核心間同步 |
| 18 | [韌體架構、驅動設計與設計模式](18-firmware-architecture.md) | 分層、HAL、狀態機、事件驅動 |
| 19 | [嵌入式 Linux 與驅動程式](19-embedded-linux.md) | 開機鏈、Device Tree、驅動模型、Yocto |
| 20 | [伺服器與 PC 韌體：BIOS/UEFI、BMC 與 OpenBMC](20-bmc-uefi.md) | UEFI、OpenBMC、Redfish、MCTP/PLDM |
| 21 | [低功耗設計](21-low-power.md) | 睡眠模式、省電技巧、功耗量測 |
| 22 | [無線通訊與 IoT 系統](22-wireless-iot.md) | BLE、Wi-Fi、Matter、MQTT、雲端架構 |
| 23 | [除錯工具與量測儀器](23-debugging-tools.md) | SWD、GDB、示波器、邏輯分析儀 |
| 24 | [韌體測試、程式碼品質與 CI/CD](24-testing-quality-cicd.md) | 單元測試、HIL、MISRA、韌體 CI |
| 25 | [量產與工廠流程：從樣品到出貨](25-manufacturing.md) | EVT/DVT/PVT、產線燒錄、校正、金鑰配發 |
| 26 | [韌體資訊安全](26-firmware-security.md) | Secure Boot、金鑰、實體攻擊、CRA 法規 |
| 27 | [功能安全與車用韌體](27-functional-safety-automotive.md) | ISO 26262、ASIL、AUTOSAR、SDV |
| 28 | [產業前沿與技術趨勢](28-industry-trends.md) | Rust、RISC-V、TinyML、台灣產業概況 |
| 29 | [韌體面試題庫（綜合實戰）](29-interview-question-bank.md) | 輸出預測、手寫程式、情境、系統設計、行為題 |
| 30 | [轉職路線、作品集與學習資源](30-career-roadmap.md) | 學習路線、作品集專案、資源 |
| — | [名詞速查](glossary.md) | 常見縮寫一句話解釋 |

## 學習路線

| 階段 | 目標 | 對應章節 |
|---|---|---|
| 一、基礎 | 看得懂暫存器、電路與 C 程式 | 01、02、03、04、05、06 |
| 二、工具鏈與開機 | 知道程式如何變成燒錄檔並開始執行 | 07、08、09 |
| 三、MCU 裸機 | 能寫驅動、處理中斷與資料流 | 10、**11（實作）**、12、13、14 |
| 四、系統化 | 控制、多任務與可維護架構 | 15、16、17、18、23、24 |
| 五、產品化 | 連網、省電、量產、安全更新 | 21、22、25、26 |
| 六、方向深化 | 依職缺選擇 | 19（Linux）、20（BIOS/BMC）、27（車用）、28（前沿） |
| 面試衝刺 | 題庫與作品集 | 29、30 + 各章面試題 |

> 以 .NET / Vue / Node.js / Linux 背景轉職為例，建議優先：04 → 05 → 06 → 11 → 12 → 14 → 16，並以第 30 章的「智慧環境監測節點」作為作品集。職缺方向上，**第 20 章（BMC / OpenBMC）** 與 **第 22 章（IoT）** 最能發揮你的後端經驗。
