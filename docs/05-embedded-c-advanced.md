# 05. 嵌入式 C 語言（二）：進階與陷阱

> **一句話**：能寫出會動的 C 不難，難的是寫出**在不同編譯器、不同最佳化等級下都正確**的 C。本章處理面試最愛考的**結構對齊、巨集、整數提升、未定義行為**。

**🎯 本章目標**：讀完後你能夠

- 計算結構的 `sizeof` 並用重排減少 padding，知道 `packed` 的代價
- 寫出安全的巨集，知道何時改用 `static inline`
- 辨識整數提升、有號無號混用、移位溢位等隱藏陷阱
- 列出常見的未定義行為，並說明為什麼 Release 版才出錯

**📚 先備**：上一章（嵌入式 C 基礎）｜**⏱ 預估**：4～5 小時

---

## 1. 結構、對齊與填充（必考）🟡

### 5.1 對齊規則

CPU 存取 N-byte 資料時，位址最好（或必須）是 N 的倍數。編譯器會自動在成員間插入**填充（padding）**。

```c
struct A {
    uint8_t  a;   // offset 0
                  // padding 3 bytes
    uint32_t b;   // offset 4
    uint8_t  c;   // offset 8
                  // padding 3 bytes（結構總大小須為最大成員對齊的倍數）
};                // sizeof = 12

struct B {
    uint32_t b;   // offset 0
    uint8_t  a;   // offset 4
    uint8_t  c;   // offset 5
                  // padding 2 bytes
};                // sizeof = 8
```

**優化技巧**：成員**由大到小排列**可減少 padding。

### 5.2 `packed`

```c
typedef struct __attribute__((packed)) {
    uint8_t  type;
    uint32_t value;
} msg_t;          // sizeof = 5
```

用於通訊協定封包。代價：
- 存取未對齊成員較慢
- **Cortex-M0/M0+ 不支援未對齊存取**，直接觸發 HardFault（編譯器通常會自動產生逐 byte 存取，但若取成員位址再透過一般指標存取就會出事）
- 結果不可攜 → 更穩健的做法是**手動序列化**（逐 byte 組合）

### 5.3 位元欄位（Bit-field）

```c
struct {
    uint32_t enable : 1;
    uint32_t mode   : 3;
    uint32_t        : 4;   // 保留
    uint32_t prescale : 8;
} cfg;
```

⚠️ 位元順序、填充、是否跨越儲存單元**由編譯器實作定義**，**不建議用來映射硬體暫存器或通訊協定**。產業主流（CMSIS）做法是用**巨集遮罩與移位**。

### 5.4 `union`

所有成員共用同一塊記憶體。

```c
typedef union {
    uint32_t word;
    uint8_t  bytes[4];
} word_u;
```

用途：型別雙關（type punning，C 中透過 union 是允許的；C++ 中是 UB）、節省記憶體、tagged union。

## 2. 前處理器與巨集 🟡

### 8.1 巨集陷阱

```c
#define SQUARE(x) x * x
SQUARE(1 + 2)   // 展開成 1 + 2 * 1 + 2 = 5，不是 9

#define SQUARE(x) ((x) * (x))   // 正確：每個參數與整體都加括號
SQUARE(i++)                    // 仍有問題：i 被遞增兩次（UB）
```

**多行巨集用 `do { } while (0)`**，確保在 `if` 中使用時行為正確：

```c
#define SWAP(a, b) do { int _t = (a); (a) = (b); (b) = _t; } while (0)
```

**原則**：能用 `static inline` 函式或 `enum` / `const` 就不要用巨集。

### 8.2 常用技巧

- `#ifndef / #define / #endif` 或 `#pragma once`：標頭檔防護
- `#` 字串化、`##` 連接 token
- 條件編譯：`#if defined(STM32F4)` 切換平台
- `_Static_assert(sizeof(msg_t) == 5, "size mismatch");`：**編譯期檢查**（C11）

## 3. 整數提升與隱式轉換（陷阱）🔴

**整數提升（Integer Promotion）**：比 `int` 小的型別在運算前會被提升為 `int`。

```c
uint8_t a = 200, b = 100;
uint8_t c = a + b;          // a+b 以 int 計算 = 300，存回 uint8_t 截斷為 44

uint8_t x = 0x0F;
if (~x == 0xF0) { }         // 永遠不成立！~x 是 int，值為 0xFFFFFFF0
if ((uint8_t)~x == 0xF0) { }// 正確
```

**有號與無號比較**：

```c
int      i = -1;
unsigned u = 1;
if (i < u) { }              // 不成立！i 被轉成 unsigned = 0xFFFFFFFF
```

**移位陷阱**：

```c
uint32_t bad1  = 1 << 31;    // 1 是 int，左移進符號位 → UB（C 標準下）
uint32_t good1 = 1u << 31;   // 正確
uint64_t bad2  = 1u << 40;   // 錯誤：1u 是 32-bit，移位超過寬度是 UB
uint64_t good2 = 1ull << 40; // 正確
```

## 4. 未定義行為（UB）清單 🔴

| UB | 範例 |
|---|---|
| 有號整數溢位 | `INT_MAX + 1` |
| 移位量 ≥ 型別寬度或為負 | `x << 32` |
| 陣列越界 | `arr[10]`（長度 10） |
| 解參考 NULL 或懸空指標 | — |
| 未初始化的區域變數 | 讀取值不確定 |
| 同一序列點間修改同一變數兩次 | `i = i++ + 1;` |
| 違反 strict aliasing | 用 `float*` 讀取 `int` 物件 |
| 有號負數右移 | **實作定義**（非 UB），多數編譯器為算術右移 |

**為什麼重要**：開啟 `-O2` 後，編譯器會利用 UB「不會發生」的假設做最佳化，導致 Debug 版正常、Release 版出錯。

## 5. 編譯器與工具鏈 🟡

| 工具 | 說明 |
|---|---|
| **arm-none-eabi-gcc** | ARM 官方 GNU 工具鏈，開源主流 |
| **Clang/LLVM** | 診斷訊息好，ARM 官方也有 LLVM 工具鏈 |
| **IAR、Keil（ARM Compiler 6）** | 商用，車用/醫療常見，有安全認證版本 |
| **newlib / newlib-nano / picolibc** | 嵌入式 C 標準函式庫 |

常用編譯選項：

| 選項 | 用途 |
|---|---|
| `-mcpu=cortex-m4 -mthumb -mfpu=fpv4-sp-d16 -mfloat-abi=hard` | 指定目標 |
| `-Os` / `-O2` | 最佳化大小 / 速度 |
| `-Wall -Wextra -Werror` | 警告即錯誤 |
| `-ffunction-sections -fdata-sections` + `-Wl,--gc-sections` | 移除未使用的程式碼 |
| `-g` | 除錯資訊（不影響燒錄大小） |

## 6. C++ 在韌體中 🔴

可以用，但通常**限制子集**：
- 禁用例外（`-fno-exceptions`）、RTTI（`-fno-rtti`）
- 避免動態配置與 STL 容器（或使用 ETL —— Embedded Template Library）
- 善用：`constexpr`、template、`enum class`、RAII（如自動釋放鎖）、namespace

## 對照你的軟體經驗

| 韌體觀念 | 你熟悉的類比 | 差異（要小心的地方） |
|---|---|---|
| 結構對齊、`packed` | C# `StructLayout(Pack = 1)`、序列化 | 韌體常直接把結構當封包，要考慮對齊與端序 |
| 巨集 | 程式碼產生器、文字範本 | 純文字替換，沒有型別檢查，參數會被重複求值 |
| 未定義行為 | （沒有直接對應） | C# 有明確定義的行為；C 的 UB 會被最佳化器利用，Debug / Release 結果不同 |
| `-Wall -Werror` + 靜態分析 | Roslyn analyzer、ESLint | 在 C 裡這是必須，不是可選 |

## 動手練習

> 標示【PC】只需電腦；標示【板】需要開發板。做完再看面試題，記憶效果更好。

1. **【PC】sizeof 猜猜看**：寫 5 種成員順序不同的結構，先手算 `sizeof` 與每個成員的 `offsetof`，再編譯印出驗證；最後加上 `_Static_assert` 鎖定大小。
2. **【PC】巨集陷阱**：實作有問題的 `SQUARE(x)`、`MAX(a,b)`，用 `gcc -E` 看展開結果，再改寫成 `static inline` 函式。
3. **【PC】陷阱清單**：把第 3 節的每個陷阱寫成小程式，用 `-Wall -Wextra -Wconversion -Wsign-compare` 編譯，記錄哪些被警告抓到、哪些沒有。
4. **【PC】UB 實驗**：用 `-O0` 與 `-O2` 編譯 `if (x + 1 > x)`（`x` 為 `int`）並比較組合語言；再用 `-fsanitize=undefined` 執行 `x = INT_MAX` 的情況。

---

## 面試常問

### Q1. 下列結構的 `sizeof` 是多少？（32-bit ARM）

```c
struct S { char a; int b; short c; char d; };
```

a(0) + pad(1~3) + b(4~7) + c(8~9) + d(10) + pad(11) = **12**。

若重排為 `int b; short c; char a; char d;` → **8**。

### Q2. 寫一個巨集求兩數最大值，有什麼問題？

```c
#define MAX(a, b) ((a) > (b) ? (a) : (b))
```

問題：參數會被求值兩次，`MAX(i++, j)` 會遞增兩次。GCC 可用 statement expression + `__typeof__` 避免，但更好的做法是寫 `static inline` 函式。

### Q3. 以下程式輸出什麼？

```c
unsigned int a = 6;
int b = -20;
(a + b > 6) ? puts("> 6") : puts("<= 6");
```

輸出 **`> 6`**。`b` 被轉換為 unsigned，-20 變成很大的數，相加結果遠大於 6。考的是**有號無號混合運算的隱式轉換**。

### Q4. `#define` 和 `typedef` 定義指標型別的差別？

```c
#define PCHAR char*
typedef char* pchar_t;
PCHAR  a, b;    // a 是 char*，b 是 char（純文字替換）
pchar_t c, d;   // c、d 都是 char*
```

### Q5. 什麼是 strict aliasing？

C 標準規定，不能用不相容型別的指標存取同一物件（`char*` 例外）。違反時編譯器可能假設兩個指標不重疊而重排讀寫。安全的型別轉換方式是 `memcpy`（會被最佳化成單一指令）或 union。

## 過時技術（知道就好）

- **依賴 bit-field 映射暫存器**：不可攜，改用 CMSIS 風格巨集。
- **用巨集取代所有小函式**：現代編譯器會自動內聯 `static inline` 函式，型別也更安全。

## 本章回顧

- 結構成員由大到小排，減少 padding；通訊封包手動序列化
- 巨集參數與整體加括號、多行用 `do { } while (0)`，能用 `inline` 就不用巨集
- 小心整數提升、有號無號混合、移位溢位
- UB 會被最佳化利用：開警告、用 Sanitizer、遵守 MISRA
