# 04. 嵌入式 C 語言（一）：基礎

> **一句話**：C 是韌體的母語。先掌握**固定寬度型別、`volatile` / `const` / `static`、指標、記憶體佈局**這四塊，就能讀懂絕大多數韌體程式碼。

**🎯 本章目標**：讀完後你能夠

- 正確使用 `stdint.h`、`volatile`、`const`、`static`
- 讀懂並寫出指標、指標運算、函式指標與複雜宣告
- 說明 `.data`、`.bss`、`.rodata`、堆疊、堆積各放什麼
- 解釋韌體為什麼避免 `malloc` 以及替代方案

**📚 先備**：第 01、03 章；會任一種 C 系語言（C#、Java、JavaScript）｜**⏱ 預估**：4～5 小時

---

## 1. 為什麼是 C 🟢

- 可直接操作記憶體與位址
- 執行期幾乎沒有額外負擔（無 GC、無 runtime）
- 每顆 MCU 都有 C 編譯器，原廠 SDK 與 RTOS 都是 C
- 可預測的程式碼大小與執行時間

> 對照你的背景：C# / JavaScript 有 GC 與邊界檢查，C 沒有。**陣列越界不會丟例外，而是默默寫壞別人的記憶體**。

## 2. 固定寬度整數型別 🟢

**永遠使用 `<stdint.h>`**，因為 `int` 的長度依平台而定（8-bit AVR 是 16-bit，ARM 是 32-bit）。

| 型別 | 說明 |
|---|---|
| `uint8_t` / `int8_t` | 8-bit |
| `uint16_t` / `int16_t` | 16-bit |
| `uint32_t` / `int32_t` | 32-bit |
| `uint64_t` | 64-bit（32-bit MCU 上運算較慢） |
| `size_t` | 物件大小，`sizeof` 的結果 |
| `uintptr_t` | 可存放指標的整數 |
| `bool`（`<stdbool.h>`） | 布林 |

## 3. 關鍵字語意（必考）🟡

### 3.1 `volatile`

告訴編譯器：此變數可能在程式碼看不到的地方被改變，**每次存取都必須實際讀寫記憶體**。

```c
volatile bool g_rx_done = false;     // ISR 設定、主迴圈讀取

void UART_IRQHandler(void) { g_rx_done = true; }

int main(void) {
    while (!g_rx_done) { }           // 沒有 volatile，編譯器可能變成無窮迴圈
}
```

使用時機：**硬體暫存器、ISR 與主程式共用變數、多任務共用旗標**。

⚠️ `volatile` **不保證原子性、不提供記憶體屏障（memory barrier）**，不是同步機制。

### 3.2 `const`

| 寫法 | 意義 |
|---|---|
| `const int *p` | 指向的**內容不可改**，指標可改 |
| `int * const p` | **指標本身不可改**，內容可改 |
| `const int * const p` | 都不可改 |

記法：**`const` 修飾它左邊的東西**（若左邊沒東西則修飾右邊）。由右往左讀：`int * const p` → 「p 是 const 指標，指向 int」。

韌體意義：`const` 全域資料會被放在 **Flash（.rodata）**，不佔寶貴的 RAM。查表（lookup table）一定要加 `const`。

### 3.3 `volatile const` 同時使用？

可以。例如**唯讀的硬體狀態暫存器**：程式不能寫（const），但硬體會改變它（volatile）。

```c
#define STATUS_REG (*(volatile const uint32_t *)0x40001000u)
```

### 3.4 `static` 的三種意義

| 位置 | 意義 |
|---|---|
| 函式內區域變數 | 生命週期延長到整個程式，**只初始化一次**，放在 .data/.bss |
| 檔案層級全域變數 | **內部連結（internal linkage）**：只有本檔案看得到，用於封裝 |
| 函式 | 只有本檔案可呼叫 |

韌體慣例：模組內部狀態一律 `static`，類似 C# 的 `private`。

### 3.5 `extern`

宣告變數或函式定義在其他檔案。標頭檔中用 `extern` 宣告，`.c` 檔中定義一次。

### 3.6 `inline`、`restrict`、`register`

- `static inline`：建議編譯器內聯展開，常用於取代函式型巨集
- `restrict`：保證指標是存取該記憶體的唯一途徑，讓編譯器做更積極的最佳化（`memcpy` 的參數就是 restrict）
- `register`：過時，現代編譯器忽略

## 4. 指標（核心中的核心）🟡

### 4.1 基礎

```c
int  x = 10;
int *p = &x;      // p 存放 x 的位址
*p = 20;          // 透過指標修改 x
```

### 4.2 指標運算

指標加 1 會前進 **`sizeof(指向型別)`** 個 byte：

```c
uint32_t arr[4];
uint32_t *p = arr;
p + 1;            // 位址前進 4 bytes
(uint8_t *)p + 1; // 位址前進 1 byte
```

### 4.3 陣列與指標的關係

- 陣列名稱在多數情況會**退化（decay）**成指向首元素的指標
- 但 `sizeof(arr)` 回傳整個陣列大小，`sizeof(ptr)` 回傳指標大小
- **陣列傳入函式後會退化成指標**，函式內無法用 `sizeof` 求長度 → 必須另外傳長度

```c
#define ARRAY_SIZE(a) (sizeof(a) / sizeof((a)[0]))
```

### 4.4 複雜宣告（面試經典）

| 宣告 | 意義 |
|---|---|
| `int *a[10]` | 10 個 `int*` 組成的陣列 |
| `int (*a)[10]` | 指向「10 個 int 陣列」的指標 |
| `int (*f)(int)` | 函式指標：參數 int，回傳 int |
| `int (*f[4])(int)` | 4 個函式指標的陣列 |
| `int **pp` | 指向指標的指標 |

讀法：**順時針螺旋法則**，從變數名開始，先右後左。

### 4.5 函式指標與回呼

韌體大量使用：中斷向量表、驅動程式介面、狀態機、回呼函式。

```c
typedef void (*uart_rx_cb_t)(uint8_t byte);

static uart_rx_cb_t s_cb;
void uart_register_rx_cb(uart_rx_cb_t cb) { s_cb = cb; }
```

用結構 + 函式指標實作「介面」（類似 C# interface）：

```c
typedef struct {
    int (*init)(void);
    int (*read)(uint8_t *buf, size_t len);
    int (*write)(const uint8_t *buf, size_t len);
} serial_ops_t;
```

### 4.6 危險指標

| 名稱 | 說明 |
|---|---|
| **野指標（Wild Pointer）** | 未初始化的指標 |
| **懸空指標（Dangling Pointer）** | 指向已釋放或已離開作用域的記憶體（如回傳區域變數的位址） |
| **NULL 指標解參考** | Cortex-M 上位址 0 通常是向量表，**讀取不一定會當機**，這讓錯誤更難發現 |

## 5. 記憶體佈局 🟡

| 區段 | 內容 | 位置 |
|---|---|---|
| **.text** | 程式碼 | Flash |
| **.rodata** | `const` 常數、字串字面值 | Flash |
| **.data** | **有初始值**的全域/static 變數 | 執行時在 RAM，初始值存在 Flash，開機時複製 |
| **.bss** | **未初始化或初始化為 0** 的全域/static 變數 | RAM，開機時清零 |
| **Heap** | `malloc` 配置 | RAM |
| **Stack** | 區域變數、函式返回位址 | RAM，通常由高位址往下成長 |

```c
int g1 = 5;              // .data
int g2;                  // .bss
static int g3 = 0;       // .bss（初始化為 0 也放 .bss）
const int g4 = 7;        // .rodata（Flash）
void f(void) {
    int local;           // stack
    static int cnt;      // .bss
    char *s = "hi";      // s 在 stack，"hi" 在 .rodata
    int *p = malloc(4);  // p 在 stack，指向 heap
}
```

詳細見第 07 章；結構的對齊與填充見下一章。

## 6. 為什麼韌體避免 `malloc` 🟡

| 問題 | 說明 |
|---|---|
| **記憶體碎片化** | 長期運行後，總空間足夠但沒有連續大區塊 → 配置失敗 |
| 執行時間不確定 | 違反即時性要求 |
| 失敗難以處理 | 嵌入式裝置沒有使用者可以「重開一下」 |
| 非執行緒安全 | 需要額外鎖 |
| 安全規範禁止 | MISRA C 規定不使用動態記憶體 |

**替代方案**：靜態配置、**記憶體池（Memory Pool，固定大小區塊）**、開機時一次配置之後不釋放、RTOS 的靜態建立 API（`xTaskCreateStatic`）。

## 對照你的軟體經驗

| 韌體觀念 | 你熟悉的類比 | 差異（要小心的地方） |
|---|---|---|
| `static` 檔案層級 | C# `private` / `internal` | C 沒有 class，用檔案當封裝邊界 |
| 結構 + 函式指標 | interface / delegate | 要自己管理生命週期，沒有 GC |
| 不用 `malloc`、用記憶體池 | 物件池（`ArrayPool<T>`） | 韌體是「預設不用動態配置」，不是效能最佳化選項 |
| `volatile` | C# 也有 `volatile` 關鍵字 | 語意不同：C 的 `volatile` 不提供記憶體屏障，不能拿來做同步 |
| 指標 | C# 的 `ref`、`Span<T>`、unsafe 指標 | C 沒有邊界檢查，越界不會丟例外，而是默默寫壞記憶體 |

## 動手練習

> 標示【PC】只需電腦；標示【板】需要開發板（建議 STM32 Nucleo、Raspberry Pi Pico 2 或 ESP32）。做完再看面試題，記憶效果更好。

1. **【PC】volatile 實驗**：寫 `int flag = 0; while (!flag) {}`，分別用 `-O0` 與 `-O2` 編譯，用 `objdump -d` 或 Compiler Explorer（godbolt.org）比較組合語言。**預期結果**：`-O2` 且沒有 `volatile` 時，迴圈變成無條件跳轉。
2. **【PC】記憶體區段觀察**：宣告各種全域、static、const、區域變數，印出位址，並用 `nm` 查看各符號所在區段（D、B、R、T）。
3. **【PC】指標練習**：不看答案寫出：交換兩數的函式、用指標反轉陣列、用函式指標陣列實作簡易命令分派（`"on"` → `led_on()`）。
4. **【PC】懸空指標**：寫一個回傳區域陣列位址的函式，用 `-Wall` 與 `-fsanitize=address` 編譯執行，觀察警告與錯誤。

---

## 面試常問

### Q1. `volatile` 是什麼？什麼時候用？能保證執行緒安全嗎？

見第 3.1 節。三大使用時機：硬體暫存器、ISR 共用變數、多任務共用變數。**不能保證**執行緒安全：它不保證原子性也不提供記憶體屏障，`counter++` 在 volatile 下仍是「讀-改-寫」三步驟，可能被中斷打斷。

### Q2. `const int *p`、`int const *p`、`int * const p` 差別？

前兩者相同：指向的內容不可改。第三個是指標本身不可改。

### Q3. `static` 有哪些用法？

見第 3.4 節：函式內延長生命週期、檔案層級限制可見性、函式限制可見性。

### Q4. 如何存取絕對位址 `0x40021000`，寫入 `0xAA55`？

```c
*(volatile uint32_t *)0x40021000u = 0xAA55u;
```

### Q5. 宣告一個函式指標陣列，每個函式接收 `int` 回傳 `void`。

```c
void (*handlers[N])(int);
// 或更易讀：
typedef void (*handler_t)(int);
handler_t handlers[N];
```

### Q6. `.data` 和 `.bss` 差在哪？為什麼要分開？

`.data` 是有非零初始值的全域/static 變數，初始值必須存在 Flash，開機時由啟動程式複製到 RAM。`.bss` 是零初始化的變數，**只需要記錄大小**，開機時清零即可，不必在 Flash 存一堆 0，節省 Flash 空間。

### Q7. 韌體為什麼避免使用 `malloc`？

見第 6 節：碎片化、時間不確定、失敗難處理、MISRA 禁止。替代：靜態配置、記憶體池。

### Q8. 下列程式有什麼問題？

```c
char *get_name(void) {
    char name[16] = "sensor";
    return name;
}
```

回傳**區域陣列的位址**，函式返回後該堆疊空間失效 → 懸空指標。修正：使用 `static`、由呼叫者傳入緩衝區、或回傳字串字面值 `const char *`。

## 過時技術（知道就好）

- **`register` 關鍵字**：現代編譯器的暫存器分配比人類好，已被忽略（C++17 移除）。
- **K&R 風格函式宣告**：`int f(a, b) int a; int b; { }`，C23 已移除。
- **用 `int` 當布林**：C99 後應使用 `<stdbool.h>`。

## 本章回顧

- 型別一律用 `stdint.h`
- `volatile` 防最佳化，不保證原子性
- `const` 資料放 Flash 省 RAM；`static` 用於封裝
- 指標 + 1 前進 `sizeof(型別)`；陣列傳入函式會退化成指標
- 韌體避免 `malloc`，改用靜態配置與記憶體池
