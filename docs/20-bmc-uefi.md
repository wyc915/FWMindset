# 20. 伺服器與 PC 韌體：BIOS/UEFI、BMC 與 OpenBMC

> **一句話**：台灣是全球伺服器與 PC 的製造重鎮，**BIOS/UEFI、BMC、EC** 是本地需求最大的韌體職缺之一。而 BMC 的 Redfish 就是 RESTful API——**這是最能直接用上你後端經驗的韌體領域**。

**🎯 本章目標**：讀完後你能夠

- 描述 x86 平台從上電到作業系統的開機流程與 UEFI 各階段
- 說明 BMC 的角色、OpenBMC 的架構與 Redfish API
- 認識 IPMI、MCTP、PLDM、SPDM 等伺服器管理與安全協定
- 判斷 BIOS、BMC、EC 三種職缺的差異與所需技能

**📚 先備**：第 09（開機）、19（嵌入式 Linux）、26 章（資安）｜**⏱ 預估**：6～8 小時

---

## 1. 一台伺服器裡有哪些韌體 🟢

```
┌──────────────────────────────── 伺服器主機板 ────────────────────────────────┐
│  CPU + PCH                    BMC（ASPEED AST2600/AST2700：ARM + Linux）    │
│   └─ BIOS/UEFI（SPI Flash）    └─ OpenBMC：Redfish、IPMI、風扇、感測器、遠端 KVM │
│                                                                             │
│  其他韌體：NIC、SSD 控制器、GPU、PSU（電源）、CPLD、硬體信任根（RoT）          │
└─────────────────────────────────────────────────────────────────────────────┘
筆電另有 EC（Embedded Controller）：鍵盤、電池充電、風扇、電源按鈕
```

| 韌體 | 執行於 | 職責 | 常見職稱 |
|---|---|---|---|
| **BIOS / UEFI** | 主 CPU（x86 / ARM 伺服器） | 初始化 CPU、記憶體、PCIe，載入作業系統 | BIOS 工程師 |
| **BMC** | 獨立的管理晶片 | 遠端管理、監控、開關機、韌體更新（主機關機也能運作） | BMC 工程師 |
| **EC** | 筆電內的小型 MCU | 鍵盤、電池、風扇、電源時序 | EC 韌體工程師 |
| CPLD / FPGA | 可程式邏輯 | 電源時序、訊號路由 | 硬體 / 邏輯工程師 |
| 硬體信任根 | 專用安全晶片 | 驗證其他韌體、防竄改 | 安全韌體工程師 |

## 2. BIOS 與 UEFI 🟡

### 2.1 Legacy BIOS vs UEFI

| | Legacy BIOS | UEFI |
|---|---|---|
| 年代 | 1980 年代 | 2005 年後成為主流 |
| 執行模式 | 16-bit 真實模式 | 32/64-bit |
| 開機磁碟 | MBR（≤ 2TB） | **GPT** |
| 開發 | 組合語言為主 | **C（EDK II）**、模組化 |
| 安全 | 無 | **UEFI Secure Boot** |
| 擴充 | Option ROM | UEFI Driver、Application、Shell |

### 2.2 UEFI 開機階段（PI 規範）

```
上電 → SEC → PEI → DXE → BDS → OS Loader → 作業系統
```

| 階段 | 全名 | 工作 |
|---|---|---|
| **SEC** | Security | 重置向量（x86 為 `0xFFFFFFF0`），把 CPU Cache 當 RAM 使用（Cache-as-RAM），建立信任根 |
| **PEI** | Pre-EFI Initialization | **初始化記憶體（DRAM Training）**、早期晶片組設定 |
| **DXE** | Driver Execution Environment | 載入大量驅動：PCIe 列舉、USB、儲存、網路、圖形；建立 ACPI / SMBIOS 表 |
| **BDS** | Boot Device Selection | 依開機順序選擇裝置，執行 Boot Manager |
| TSL / RT | Transient System Load / Runtime | 交給 OS Loader；Runtime Services 在 OS 運作時仍可呼叫（如讀寫 UEFI 變數） |

### 2.3 關鍵技術名詞

| 名詞 | 說明 |
|---|---|
| **EDK II（TianoCore）** | 開源 UEFI 參考實作，商用 BIOS 的基礎 |
| **ACPI** | 作業系統與韌體間的電源與裝置描述介面：DSDT / SSDT（以 ASL 撰寫）、FADT、MADT |
| **SMBIOS** | 系統資訊表（型號、序號、記憶體），`dmidecode` 讀取的就是它 |
| **SMM** | System Management Mode：x86 最高權限的隔離執行模式，常是攻擊目標 |
| **Intel FSP / AMD openSIL** | 晶片廠提供的矽初始化程式庫，BIOS 廠整合使用 |
| **coreboot** | 開源輕量韌體，常搭配 UEFI payload（Chromebook、部分伺服器） |
| UEFI Secure Boot | 金鑰階層：PK → KEK → db（允許）/ dbx（撤銷），驗證開機載入程式簽章 |
| Capsule Update | UEFI 標準的韌體更新封裝 |
| Intel Boot Guard / AMD PSB | 由 CPU 硬體驗證 BIOS 的第一階段 |
| Intel ME / AMD PSP | CPU 內的獨立管理 / 安全子系統 |

**主要廠商**：AMI（Aptio）、**Insyde（系微，台灣）**、Phoenix；以及各 ODM 的 BIOS 團隊。

## 3. BMC 與 OpenBMC 🟡

### 3.1 BMC 做什麼

**BMC（Baseboard Management Controller）**：主機板上的獨立小電腦，只要插著電（Standby 電源）就會運作，即使主機關機或當機也能遠端管理。

| 功能 | 說明 |
|---|---|
| 電源控制 | 遠端開機、關機、重開 |
| **感測器監控** | 溫度、電壓、電流、風扇轉速 |
| **風扇控制** | 依溫度調整轉速（就是 PID 控制！） |
| 事件日誌（SEL） | 記錄硬體錯誤、溫度告警 |
| 遠端主控台 | KVM over IP、Serial over LAN（SOL） |
| 虛擬媒體 | 遠端掛載 ISO 安裝作業系統 |
| 韌體更新 | 更新 BIOS、BMC 自身、其他元件 |
| 資產資訊 | FRU（序號、料號）、硬體清單 |

**主流晶片**：**ASPEED（信驊，台灣）AST2600 / AST2700**，全球伺服器 BMC 市佔率極高；另有 Nuvoton（新唐）NPCM 系列。

### 3.2 OpenBMC 架構

**OpenBMC**：Linux 基金會的開源 BMC 韌體，Meta、Google、Microsoft、IBM 等雲端業者與台灣 ODM 廣泛採用。

```
               Redfish（bmcweb）   IPMI（ipmid）   Web UI（webui-vue）
                       │                │                │
                       └──────── D-Bus（systemd、sdbusplus）────────┘
                                         │
     phosphor-* 服務：sensors、fan control、power、logging、inventory、firmware update
                                         │
                       Linux Kernel 驅動（I²C、PECI、hwmon、GPIO、eSPI）
                                         │
                              Yocto 建置 → U-Boot + Kernel + rootfs
```

| 元件 | 說明 |
|---|---|
| **Yocto** | 建置整個 BMC 映像（第 19 章） |
| **D-Bus** | 所有服務之間的通訊匯流排（物件 + 介面 + 屬性 + 訊號） |
| **bmcweb** | C++ 實作的 Redfish 與 Web 伺服器 |
| phosphor-* | 各功能服務（多數為 C++17/20） |
| **Entity Manager** | 依 JSON 設定檔動態描述硬體，同一份映像支援多種機型 |
| webui-vue | **Vue.js** 寫的管理介面 |

> 對你的背景：OpenBMC 的日常工作包含 **REST API（Redfish）、Linux 服務、Vue 前端、Yocto、CI**——幾乎就是「嵌入式版的全端」。

### 3.3 Redfish

DMTF 制定的**新一代伺服器管理標準**，取代 IPMI：**RESTful + JSON + HTTPS + OData**。

```bash
# 列出系統
curl -k -u admin:password https://bmc-ip/redfish/v1/Systems

# 讀取溫度感測器（新版 schema 為 ThermalSubsystem）
curl -k -u admin:password https://bmc-ip/redfish/v1/Chassis/chassis/Thermal

# 遠端開機
curl -k -u admin:password -X POST -H "Content-Type: application/json" \
  -d '{"ResetType": "On"}' \
  https://bmc-ip/redfish/v1/Systems/system/Actions/ComputerSystem.Reset
```

| 資源 | 內容 |
|---|---|
| `/redfish/v1/Systems` | 主機（CPU、記憶體、開機設定） |
| `/redfish/v1/Chassis` | 機箱、感測器、電源、散熱 |
| `/redfish/v1/Managers` | BMC 本身、網路設定 |
| `/redfish/v1/UpdateService` | 韌體更新 |
| `/redfish/v1/EventService` | 事件訂閱（推播通知） |
| `/redfish/v1/SessionService`、`AccountService` | 認證與帳號 |

### 3.4 IPMI（舊標準，仍常見）

```bash
ipmitool -I lanplus -H bmc-ip -U admin -P password power status
ipmitool -I lanplus -H bmc-ip -U admin -P password sdr list     # 感測器
ipmitool -I lanplus -H bmc-ip -U admin -P password sel list     # 事件日誌
```

IPMI 有已知安全弱點（如 IPMI 2.0 RAKP 雜湊洩漏），新部署建議停用 IPMI over LAN，改用 Redfish。

## 4. 伺服器管理與安全協定 🔴

| 協定 | 層級 | 用途 |
|---|---|---|
| **MCTP** | 傳輸層 | 管理元件間的訊息傳輸，可跑在 SMBus/I²C、**I3C**、PCIe VDM、USB 上 |
| **PLDM** | 資料模型 | 平台監控（Type 2）、**韌體更新（Type 5）**、FRU 資料；BMC 用它管理 NIC、GPU、SSD |
| **SPDM** | 安全 | 裝置身分驗證與量測證明（Attestation）：確認 GPU / NIC 的韌體未被竄改 |
| **NC-SI** | 網路 | BMC 透過主機網卡的側頻（sideband）上網 |
| eSPI | 匯流排 | BMC / EC 與 PCH 間的通訊（取代 LPC） |
| PECI | 匯流排 | 讀取 Intel CPU 溫度與狀態 |
| **NIST SP 800-193（PFR）** | 安全規範 | 平台韌體韌性：保護、偵測、復原 |
| **OCP Caliptra** | 硬體信任根 | Google、Microsoft、AMD、NVIDIA 推動的開源晶片內信任根 |
| OCP DC-SCM | 硬體模組化 | BMC 與信任根做成可替換的獨立模組 |

> AI 伺服器（GPU 機櫃）讓 BMC 的工作量大增：大量 GPU、NVLink 交換器、液冷系統都要透過 MCTP/PLDM/SPDM 監控與安全更新。

## 5. EC 韌體（筆電）🟡

| 項目 | 說明 |
|---|---|
| 晶片 | ITE（聯陽，台灣）、Nuvoton、Microchip 等 EC 專用 MCU |
| 功能 | 鍵盤矩陣掃描、電池充電與電量計（SMBus）、風扇、電源按鈕與開機時序、熱管理、LED |
| 介面 | 透過 eSPI / LPC 與 PCH 溝通，提供 ACPI EC 介面給作業系統 |
| 開源 | **Chrome EC**（Chromebook），且 ChromeOS 的 EC 正逐步改用 **Zephyr RTOS** |

EC 本質就是**傳統 MCU 韌體**：GPIO、計時器、PWM、ADC、SMBus、狀態機、低功耗。

## 6. 職缺比較與入門建議 🟢

| | BIOS / UEFI | BMC（OpenBMC） | EC |
|---|---|---|---|
| 語言 | C、少量組語、ASL | **C++、Python、Shell**、少量 C | C |
| 平台 | x86 / ARM 伺服器 CPU | ARM + Linux | MCU |
| 需要的知識 | x86 架構、PCIe、ACPI、記憶體初始化 | **Linux、Yocto、D-Bus、Redfish、I²C/PMBus** | 周邊、電源時序、低功耗 |
| 與你背景的距離 | 遠 | **最近** | 中 |

**BMC 入門路線**：
1. 在 QEMU 跑 OpenBMC（官方支援 `romulus`、`ast2600-evb` 等機型），用瀏覽器與 Redfish 操作
2. 讀 `bmcweb` 程式碼，追一個 Redfish 請求如何變成 D-Bus 呼叫
3. 用 `busctl` 探索 D-Bus 物件
4. 為某個感測器寫 Entity Manager 設定，或修一個 Gerrit 上的小問題
5. 學 Yocto layer 與 recipe

## 對照你的軟體經驗

| 韌體觀念 | 你熟悉的類比 | 差異（要小心的地方） |
|---|---|---|
| Redfish | REST API + JSON + OData | 規格由 DMTF 定義，schema 要嚴格遵守 |
| D-Bus | 服務間的 RPC / 訊息匯流排（類似 gRPC + pub/sub） | 單機內通訊，物件路徑 + 介面 + 屬性 |
| OpenBMC 服務 | 微服務 + systemd | 每個功能是一個 daemon，透過 D-Bus 協作 |
| BMC 遠端管理 | 雲端主機的管理平面（Control Plane） | 主機當機時 BMC 仍可運作，所以它是「最後一道管理手段」 |
| SEL / Event | 稽核日誌、告警 | 硬體事件，需在斷電後保留 |

## 動手練習

> 標示【PC】只需電腦；標示【板】需要開發板。做完再看面試題，記憶效果更好。

1. **【PC】OpenBMC on QEMU**：依 OpenBMC 官方文件下載 `romulus` 或 AST2600 映像，用 QEMU 啟動後，透過瀏覽器登入 Web UI。
2. **【PC】Redfish 探索**：對 QEMU 中的 BMC 呼叫 `/redfish/v1/` 根目錄，順著 `@odata.id` 連結走訪 Systems、Chassis、Managers，並用 Python `requests` 寫一個列出所有感測器讀值的腳本。
3. **【PC】D-Bus 探索**：SSH 進入 BMC，用 `busctl tree xyz.openbmc_project.State.Host` 與 `busctl introspect` 查看物件與屬性。
4. **【PC】UEFI Hello World**：用 EDK II 編譯 `HelloWorld.efi`，在 QEMU + OVMF 的 UEFI Shell 中執行。
5. **【PC】ACPI 與 SMBIOS**：在你的 Linux 電腦執行 `sudo dmidecode -t system` 與 `sudo acpidump > acpi.dat && acpixtract -a acpi.dat && iasl -d dsdt.dat`，觀察 SMBIOS 與 DSDT 內容。

---

## 面試常問

### Q1. 說明 UEFI 的開機階段。

SEC（重置向量、Cache-as-RAM、信任根）→ PEI（初始化 DRAM 與早期晶片組）→ DXE（載入驅動、列舉 PCIe、建立 ACPI/SMBIOS 表）→ BDS（選擇開機裝置）→ OS Loader → 作業系統；Runtime Services 在 OS 執行期間仍可使用。

### Q2. Legacy BIOS 與 UEFI 的差別？

UEFI 以 C 開發、模組化，在 32/64-bit 模式執行，支援 GPT 大容量磁碟、網路開機、UEFI Shell、Secure Boot 與標準化驅動模型；Legacy BIOS 以 16-bit 真實模式執行，僅支援 MBR，擴充性與安全性差。

### Q3. BMC 是什麼？為什麼主機關機時還能運作？

BMC 是主機板上獨立的管理控制器（通常是 ARM SoC 跑 Linux），由待機電源供電，與主 CPU 無關。它負責遠端電源控制、感測器監控、風扇控制、事件記錄、遠端主控台與韌體更新，讓資料中心可以在不碰機器的情況下管理伺服器。

### Q4. Redfish 與 IPMI 的差別？

IPMI 是 1998 年的二進位協定，擴充性與安全性不足；Redfish 是 DMTF 制定的 RESTful API，使用 HTTPS + JSON + OData schema，易於整合現代管理工具、可擴充、支援事件訂閱，是新一代標準。

### Q5. OpenBMC 中，一個 Redfish 請求如何讀到感測器的值？

bmcweb 收到 HTTPS 請求並驗證身分 → 透過 D-Bus 查詢對應的物件（如 `xyz.openbmc_project.Sensor.Value` 介面）→ 感測器服務（如 dbus-sensors）透過 Linux hwmon / I²C 驅動讀取硬體並更新 D-Bus 屬性 → bmcweb 依 Redfish schema 組成 JSON 回應。

### Q6. 什麼是 PLDM、MCTP、SPDM？

MCTP 是管理訊息的傳輸層（可跑在 I²C、I3C、PCIe 上）；PLDM 是其上的資料模型，用於監控、FRU 與韌體更新；SPDM 用於裝置身分驗證與韌體量測證明。三者讓 BMC 能標準化地管理與驗證 GPU、NIC、SSD 等元件。

### Q7. UEFI Secure Boot 的金鑰結構？

PK（Platform Key，平台擁有者）簽署 KEK；KEK（Key Exchange Key）用來更新 db / dbx；db 存放允許的簽章或憑證，dbx 存放被撤銷的。開機時韌體依 db / dbx 驗證每個 EFI 執行檔的簽章。

## 過時技術（知道就好）

- **Legacy BIOS / CSM 相容模式**：Intel 已移除新平台的 CSM 支援，新系統一律 UEFI。
- **IPMI over LAN 作為主要管理介面**：安全性不足，逐漸被 Redfish 取代（IPMI 仍保留於本機 KCS 介面）。
- **LPC 匯流排**：被 eSPI 取代。

## 本章回顧

- 伺服器韌體：BIOS/UEFI（主 CPU）、BMC（獨立管理）、EC（筆電）
- UEFI：SEC → PEI → DXE → BDS；EDK II、ACPI、SMBIOS、Secure Boot
- OpenBMC = Yocto + Linux + D-Bus + Redfish（bmcweb）+ Vue Web UI
- MCTP / PLDM / SPDM 是 AI 伺服器時代 BMC 的關鍵協定
- 台灣優勢：ASPEED BMC 晶片、ODM、BIOS 廠、EC 晶片 —— 職缺多且最貼近你的背景
