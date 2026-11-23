# 11. 實戰：從零點亮 LED 與讀懂 Datasheet

> **一句話**：不用 IDE 範本、不用 HAL，只靠 **Reference Manual + 幾十行 C + Linker Script**，從上電一路走到 LED 閃爍——走完這一章，前面所有觀念會串成一條線。

**🎯 本章目標**：讀完後你能夠

- 從官方文件中自己查出周邊的基底位址、暫存器偏移與位元定義
- 不依賴任何原廠函式庫，寫出向量表、啟動程式、Linker Script
- 用 SysTick 中斷產生精準的 1ms 時基
- 用除錯器與邏輯分析儀驗證程式真的照你預期運作

**📚 先備**：第 03、04、06、07、09、10 章｜**⏱ 預估**：6～8 小時（實作）

---

## 1. 準備 🟢

### 1.1 硬體與軟體

| 項目 | 本章使用 | 說明 |
|---|---|---|
| 開發板 | **STM32 Nucleo-F446RE** | Cortex-M4F、512KB Flash、128KB SRAM，板上有 ST-LINK 除錯器 |
| 編譯器 | `arm-none-eabi-gcc` | Ubuntu：`sudo apt install gcc-arm-none-eabi` |
| 燒錄 / 除錯 | OpenOCD + GDB（或 `st-flash`） | `sudo apt install openocd gdb-multiarch` |
| 量測（選用） | 入門邏輯分析儀 | 驗證閃爍週期 |

> 用其他開發板也可以：**流程完全相同，只有位址與位元不同**。本章的重點正是教你「如何自己查出這些數字」。

### 1.2 要準備的文件

| 文件 | 編號（F446RE） | 用途 |
|---|---|---|
| 開發板使用手冊 | **UM1724**（Nucleo-64） | 查 LED、按鈕接在哪個腳位 |
| 晶片 Datasheet | STM32F446xC/E Datasheet | 記憶體容量、腳位功能、電氣特性 |
| **Reference Manual** | **RM0390** | 每個周邊的暫存器（本章主角） |
| Programming Manual | **PM0214** | Cortex-M4 核心：SysTick、NVIC、例外 |

## 2. 讀懂 Datasheet 的方法 🟢

### 2.1 五步驟查詢法

```
1. 開發板手冊：功能 → 腳位
      「LD2 使用者 LED 接到 PA5，高電位亮」
2. Reference Manual「Memory map」：周邊 → 基底位址
      GPIOA = 0x4002_0000、RCC = 0x4002_3800
3. Reference Manual 周邊章節「Register map」：暫存器 → 偏移量
      GPIOx_MODER 偏移 0x00、GPIOx_ODR 偏移 0x14、GPIOx_BSRR 偏移 0x18
4. 暫存器說明：位元 → 意義
      MODER 的 bit[11:10] 控制 PA5，01 = 一般輸出
5. 找「前置條件」：時脈、解鎖、順序
      RCC_AHB1ENR 的 GPIOAEN（bit 0）必須先設為 1
```

### 2.2 看懂暫存器說明

Reference Manual 中每個暫存器都長得像這樣（以 GPIOx_MODER 為例的結構說明）：

| 欄位 | 你要讀出的資訊 |
|---|---|
| **Address offset** | 相對於周邊基底位址的偏移（MODER = 0x00） |
| **Reset value** | 重置後的預設值（GPIOA 的 MODER 預設不是 0，因為 PA13/PA14 是除錯腳位！） |
| **位元圖** | 每個欄位佔哪些 bit |
| **存取類型** | `rw` 可讀寫、`r` 唯讀、`w` 唯寫、**`rc_w1` / `w1c` 寫 1 清除**、`rs` 寫 1 設定 |
| **Reserved** | 保留位：**必須保持重置值**，所以要用 Read-Modify-Write 而不是直接覆寫 |

> **第一個陷阱**：如果你直接寫 `GPIOA_MODER = (1 << 10);`，會把 PA13/PA14（SWD 除錯腳位）改成輸入，**除錯器立刻斷線**。這正是「保留重置值、只改自己的欄位」的重要性。

### 2.3 讀外部晶片的 Datasheet（以 BME280 感測器為例）

| 要找的資訊 | 在哪裡 | BME280 範例 |
|---|---|---|
| 介面與位址 | Interface 章節 | I²C 位址 0x76（SDO 接地）或 0x77 |
| **身分確認暫存器** | Register map | `chip_id`（0xD0）讀值應為 **0x60** —— 驅動第一步永遠先讀它 |
| 重置方式 | Register map | 寫 0xB6 到 `reset`（0xE0） |
| 設定暫存器 | Register map | `ctrl_meas`（0xF4）設定取樣與模式 |
| 資料暫存器與格式 | Data readout | 溫度在 0xFA～0xFC，20-bit，需搭配校正參數計算 |
| 時序 | Electrical / Timing | I²C 最高速率、上電後需等待的時間 |
| 範例程式 | 原廠 GitHub | Bosch 提供官方驅動（BME280_SensorAPI），可對照驗證 |

**讀 Datasheet 的心法**：
1. 先讀 **Overview 與 Block Diagram**，建立整體概念
2. 直接跳到 **Register Map** 與 **典型應用流程（Typical Operation / Flow Chart）**
3. 時序與電氣特性用到再查
4. 最後一定要看 **Errata**

## 3. 專案結構 🟡

```
blinky/
├── main.c        # 應用程式：直接操作暫存器
├── startup.c     # 向量表 + Reset_Handler
├── link.ld       # Linker Script
└── Makefile
```

## 4. Linker Script 🟡

```ld
/* link.ld：STM32F446RE —— Flash 512K @ 0x08000000，SRAM 128K @ 0x20000000 */
MEMORY
{
  FLASH (rx)  : ORIGIN = 0x08000000, LENGTH = 512K
  RAM   (rwx) : ORIGIN = 0x20000000, LENGTH = 128K
}
_estack = ORIGIN(RAM) + LENGTH(RAM);

SECTIONS
{
  .isr_vector : { KEEP(*(.isr_vector)) } > FLASH
  .text   : { *(.text*) *(.rodata*) . = ALIGN(4); } > FLASH
  _sidata = LOADADDR(.data);
  .data   : { _sdata = .; *(.data*) . = ALIGN(4); _edata = .; } > RAM AT > FLASH
  .bss    : { _sbss = .; *(.bss*) *(COMMON) . = ALIGN(4); _ebss = .; } > RAM
}
```

數字從哪來？**Datasheet 的記憶體容量**與 **Reference Manual 的 Memory map**。

## 5. 啟動程式與向量表 🟡

```c
/* startup.c */
#include <stdint.h>

extern uint32_t _estack, _sidata, _sdata, _edata, _sbss, _ebss;
int main(void);
void SysTick_Handler(void);

void Reset_Handler(void) {
    uint32_t *src = &_sidata, *dst = &_sdata;
    while (dst < &_edata) *dst++ = *src++;          /* 複製 .data */
    for (dst = &_sbss; dst < &_ebss; ) *dst++ = 0;  /* 清零 .bss */
    main();
    for (;;) { }
}

void Default_Handler(void) { for (;;) { } }         /* 未預期的例外停在這裡，方便除錯 */

/* 向量表：前 16 個是 Cortex-M 系統例外（PM0214），之後是晶片中斷（本例未使用） */
__attribute__((section(".isr_vector"), used))
const void *const vector_table[16] = {
    &_estack,          /* 0  初始 MSP */
    Reset_Handler,     /* 1  Reset */
    Default_Handler,   /* 2  NMI */
    Default_Handler,   /* 3  HardFault */
    Default_Handler,   /* 4  MemManage */
    Default_Handler,   /* 5  BusFault */
    Default_Handler,   /* 6  UsageFault */
    0, 0, 0, 0,        /* 7–10 保留 */
    Default_Handler,   /* 11 SVCall */
    Default_Handler,   /* 12 Debug Monitor */
    0,                 /* 13 保留 */
    Default_Handler,   /* 14 PendSV */
    SysTick_Handler,   /* 15 SysTick */
};
```

> 不需要寫 `| 1` 讓位址變奇數（Thumb bit）：編譯器對 Thumb 函式的位址會自動設定最低位元。

## 6. 主程式：直接操作暫存器 🟡

```c
/* main.c */
#include <stdint.h>

#define REG(addr)    (*(volatile uint32_t *)(addr))

/* RM0390 Memory map */
#define RCC_BASE     0x40023800u
#define GPIOA_BASE   0x40020000u
#define GPIOC_BASE   0x40020800u

/* RM0390 暫存器偏移 */
#define RCC_AHB1ENR  REG(RCC_BASE + 0x30u)
#define GPIOA_MODER  REG(GPIOA_BASE + 0x00u)
#define GPIOA_BSRR   REG(GPIOA_BASE + 0x18u)
#define GPIOA_ODR    REG(GPIOA_BASE + 0x14u)
#define GPIOC_IDR    REG(GPIOC_BASE + 0x10u)

/* PM0214：SysTick（核心私有周邊，所有 Cortex-M 位址相同） */
#define SYST_CSR     REG(0xE000E010u)
#define SYST_RVR     REG(0xE000E014u)
#define SYST_CVR     REG(0xE000E018u)

#define LED_PIN      5u     /* UM1724：LD2 → PA5 */
#define BTN_PIN      13u    /* UM1724：B1  → PC13，按下為低電位 */

static volatile uint32_t s_ticks;                  /* ISR 會修改 → volatile */

void SysTick_Handler(void) { s_ticks++; }

static void delay_ms(uint32_t ms) {
    uint32_t start = s_ticks;
    while ((uint32_t)(s_ticks - start) < ms) { }   /* 無號減法：tick 溢位也正確 */
}

int main(void) {
    /* 1. 開啟 GPIOA、GPIOC 時脈（RCC_AHB1ENR：GPIOAEN = bit0、GPIOCEN = bit2） */
    RCC_AHB1ENR |= (1u << 0) | (1u << 2);
    (void)RCC_AHB1ENR;                              /* 讀回一次，確保時脈生效後才存取 GPIO */

    /* 2. PA5 設為一般輸出：MODER5[11:10] = 01，只改這兩個 bit */
    GPIOA_MODER = (GPIOA_MODER & ~(3u << (LED_PIN * 2))) | (1u << (LED_PIN * 2));

    /* 3. SysTick：重置後系統時脈為內部 HSI 16MHz → 每 16000 個週期 = 1ms */
    SYST_RVR = 16000u - 1u;
    SYST_CVR = 0;
    SYST_CSR = (1u << 2) | (1u << 1) | (1u << 0);  /* CLKSOURCE=CPU、TICKINT、ENABLE */

    for (;;) {
        uint32_t period = (GPIOC_IDR & (1u << BTN_PIN)) ? 500u : 100u;  /* 按住按鈕閃更快 */
        GPIOA_BSRR = (1u << LED_PIN);               /* 設為高：原子操作，不需 RMW */
        delay_ms(period);
        GPIOA_BSRR = (1u << (LED_PIN + 16));        /* 高 16 位元 = 清除 */
        delay_ms(period);
    }
}
```

每一行對照的文件：

| 程式碼 | 依據 |
|---|---|
| `0x40023800`、`0x40020000` | RM0390 Memory map 表格 |
| `+ 0x30`、`(1u << 0)` | RM0390 RCC_AHB1ENR 暫存器說明 |
| `MODER` 每支腳 2 bit、`01` = 輸出 | RM0390 GPIO 章節 |
| `BSRR` 低 16 位設定、高 16 位清除 | RM0390 GPIO 章節 |
| PA5、PC13 | UM1724 開發板手冊 |
| `0xE000E010` 與位元意義 | PM0214 SysTick 章節 |
| 16MHz | RM0390 RCC 章節：重置後使用 HSI |

> 註：這裡省略了時脈設定（PLL），所以 CPU 以 16MHz 運作。實際產品通常會先設定 PLL 與 Flash wait state，再設定 SysTick。

## 7. 建置與燒錄 🟡

```make
# Makefile
CC      = arm-none-eabi-gcc
CFLAGS  = -mcpu=cortex-m4 -mthumb -O2 -g -Wall -Wextra -ffreestanding
LDFLAGS = -T link.ld -nostdlib -Wl,--gc-sections -Wl,-Map=blinky.map

blinky.elf: main.c startup.c link.ld
	$(CC) $(CFLAGS) main.c startup.c $(LDFLAGS) -o $@
	arm-none-eabi-size $@

flash: blinky.elf
	openocd -f board/st_nucleo_f4.cfg -c "program blinky.elf verify reset exit"

clean:
	rm -f blinky.elf blinky.map
```

```bash
make && make flash
```

**預期結果**：`size` 顯示 text 只有約 200～300 bytes；LD2 每 0.5 秒切換，按住藍色按鈕變成每 0.1 秒。

## 8. 驗證與除錯 🟡

| 驗證 | 方法 |
|---|---|
| 向量表正確 | `arm-none-eabi-objdump -s -j .isr_vector blinky.elf`：第一個 word 應為 `0x20020000`（RAM 結尾），第二個是 Reset_Handler 位址（奇數） |
| 程式有進 main | GDB：`target extended-remote :3333` → `monitor reset halt` → `b main` → `c` |
| 時脈有開 | GDB：`x/x 0x40023830` 確認 bit0、bit2 為 1 |
| 閃爍週期 | 邏輯分析儀量 PA5（Nucleo 上 Arduino 接頭 D13），應為 500ms ± 1% 左右（HSI 誤差） |
| SysTick 運作 | GDB：`watch s_ticks` 或 `p s_ticks` 觀察遞增 |

### 常見失敗與原因

| 症狀 | 原因 |
|---|---|
| LED 完全不亮 | 忘記開 GPIOA 時脈；MODER 位移算錯 |
| 燒錄後除錯器斷線 | 直接覆寫 GPIOA_MODER，把 PA13/PA14 改掉了 → 按住 Reset 再連線，或用 `connect under reset` |
| 停在 Default_Handler | 向量表沒放到 0x08000000（檢查 `KEEP` 與 section 名稱）、SP 位址錯誤 |
| LED 常亮不閃 | `s_ticks` 沒加 `volatile`、SysTick 沒啟用、Handler 名稱拼錯（變成沒被呼叫的普通函式） |
| 週期明顯不對 | 時脈假設錯誤（某些板子出廠設定不同）|

## 9. 下一步：逐步加功能 🔴

依序加入，每一步都只靠 Reference Manual：

1. **時脈設定**：HSE + PLL 到 180MHz（記得先設 Flash wait state 與電壓調節器）
2. **USART2 printf**（Nucleo 的 USART2 透過 ST-LINK 變成 USB 虛擬序列埠，PA2/PA3）
3. **EXTI 按鈕中斷**（需要 SYSCFG 與 NVIC 設定）
4. **計時器 PWM 呼吸燈**（TIM2_CH1 也可以接到 PA5）
5. 改用 **CMSIS 標頭檔**（`stm32f446xx.h`）取代自己定義的位址，比較可讀性
6. 再對照原廠 HAL 的寫法，理解 HAL 幫你做了哪些事

---

## 面試常問

### Q1. 不使用任何函式庫，如何讓一顆 MCU 的 LED 閃爍？

說明完整流程：查開發板手冊找出腳位 → 查 Reference Manual 找 RCC 與 GPIO 基底位址、暫存器偏移 → 開啟 GPIO 時脈 → 用 Read-Modify-Write 設定腳位為輸出 → 用 BSRR 或 ODR 控制輸出 → 用 SysTick 或計時器做延遲。另外需要向量表（初始 SP + Reset_Handler）、啟動程式（複製 .data、清零 .bss）與 Linker Script。

### Q2. 為什麼設定 MODER 時要先清除再設定，不能直接覆寫？

暫存器中其他腳位的設定（以及保留位元）會被一起覆寫。以 STM32 的 GPIOA 為例，PA13/PA14 預設為 SWD 除錯功能，覆寫成 0 會讓除錯器斷線。

### Q3. 為什麼存取周邊暫存器的指標要宣告為 `volatile`？

暫存器的值可能被硬體改變（如 IDR 反映按鈕狀態），對暫存器的寫入也有副作用。沒有 `volatile`，編譯器可能把讀取快取在暫存器中，或刪除「看起來沒用」的重複寫入。

### Q4. BSRR 和 ODR 有什麼差別？

ODR 是輸出資料暫存器，修改單一 bit 需要讀-改-寫，可能被中斷打斷造成競爭。BSRR 寫 1 到低 16 位設定對應腳位、寫 1 到高 16 位清除對應腳位，寫 0 無作用，是**單次寫入的原子操作**。

### Q5. 拿到一顆沒用過的感測器，你會怎麼開始寫驅動？

讀 Overview 與介面章節 → 確認 I²C 位址或 SPI 模式 → 先讀 chip ID 暫存器確認通訊正常 → 依 Datasheet 的典型流程設定（重置、設定模式、等待轉換）→ 讀取並依公式轉換資料 → 對照原廠範例驗證數值 → 查 Errata → 加入錯誤處理與逾時。過程中用邏輯分析儀確認實際波形。

## 本章回顧

- 開發板手冊查腳位、Reference Manual 查周邊暫存器、Programming Manual 查核心
- 開時脈 → Read-Modify-Write 設定 → 原子暫存器輸出
- 向量表 + 啟動程式 + Linker Script 是韌體的「骨架」
- 驅動第一步：讀 chip ID 確認通訊
- 每一個數字都要說得出它出自哪份文件的哪個表
