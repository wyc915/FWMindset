# 08. 組合語言與反組譯：看懂編譯器產生的程式碼

> **一句話**：韌體工程師很少「寫」組合語言，但常常要「**讀**」：HardFault 停在哪一行、`volatile` 有沒有生效、最佳化做了什麼、為什麼這段 ISR 太慢——答案都在反組譯裡。

**🎯 本章目標**：讀完後你能夠

- 認得 ARM Thumb-2 的常見指令（載入/儲存、運算、比較、分支、堆疊）
- 說明 AAPCS 呼叫慣例：參數、回傳值、哪些暫存器要保存
- 用 `objdump`、Compiler Explorer 對照 C 與組合語言
- 從 HardFault 的 PC 值找到出錯指令並推理原因

**📚 先備**：第 03（CPU 暫存器）、04、07 章｜**⏱ 預估**：4～5 小時

---

## 1. 為什麼要會讀組合語言 🟢

| 情境 | 讀組合語言能告訴你 |
|---|---|
| HardFault 時 PC = `0x08001A2C` | 是哪一條 `ldr` / `str` 存取了壞位址，暫存器裡的值是什麼 |
| 懷疑 `volatile` 沒生效 | 迴圈裡有沒有每次重新 `ldr` |
| ISR 太慢 | 有沒有呼叫到軟體浮點、除法函式（`__aeabi_fdiv`、`__aeabi_uidiv`） |
| 程式碼太大 | 哪個函式被展開、哪裡被 `printf` 拖進大量程式 |
| 啟動程式、Context Switch | 這些本來就用組合語言寫（PendSV Handler） |
| 面試 | 「`i++` 編譯後是幾條指令？為什麼不是原子操作？」 |

## 2. Thumb-2 指令速查 🟢

Cortex-M 只執行 **Thumb / Thumb-2** 指令集（16/32-bit 混合長度）。

| 類別 | 指令 | 意義 |
|---|---|---|
| 搬移 | `movs r0, #5` | r0 = 5（`s` 結尾表示會更新旗標） |
| | `mov r1, r0` | r1 = r0 |
| | `movw` / `movt` | 分兩次載入 32-bit 常數的低 / 高 16 位元 |
| 載入 | `ldr r0, [r1]` | r0 = *(uint32_t *)r1 |
| | `ldr r0, [r1, #4]` | r0 = *(uint32_t *)(r1 + 4)（結構成員、陣列元素） |
| | `ldrb` / `ldrh` / `ldrsb` | 載入 8 / 16-bit（`s` = 有號擴展） |
| | `ldr r3, [pc, #8]` | 從**常數池（Literal Pool）**載入常數，常用來取得周邊位址 |
| 儲存 | `str r2, [r3, #24]` | *(uint32_t *)(r3 + 24) = r2 |
| | `strb` / `strh` | 儲存 8 / 16-bit |
| 運算 | `add` `sub` `mul` `udiv` `sdiv` | 加減乘除（M0/M0+ **沒有**除法指令） |
| 位元 | `and` `orr` `eor` `bic` `lsl` `lsr` `asr` | AND、OR、XOR、清除位元（a & ~b）、移位 |
| 比較 | `cmp r0, #0` / `tst r0, #4` | 設定旗標（N、Z、C、V），不存結果 |
| 分支 | `b` / `beq` / `bne` / `bgt`… | 跳轉 / 條件跳轉 |
| | `cbz r1, label` / `cbnz` | 為 0 / 不為 0 時跳轉（Thumb-2） |
| | `bl func` | 呼叫函式（返回位址存到 LR） |
| | `bx lr` | 從函式返回 |
| 堆疊 | `push {r4, lr}` / `pop {r4, pc}` | 保存 / 還原暫存器；`pop` 到 PC 等於返回 |
| 條件執行 | `it eq` / `ite` | If-Then 區塊（後面 1～4 條指令依條件執行） |
| 特殊 | `cpsid i` / `cpsie i` | 關 / 開中斷（PRIMASK） |
| | `wfi` / `wfe` | 睡眠等待中斷 / 事件 |
| | `dmb` / `dsb` / `isb` | 記憶體屏障 |
| | `ldrex` / `strex` | 獨佔存取（原子操作基礎） |
| | `bkpt` | 軟體中斷點 |

## 3. AAPCS 呼叫慣例 🟡

**AAPCS（Arm Architecture Procedure Call Standard）** 規定 C 函式之間如何傳遞資料：

| 暫存器 | 用途 | 誰負責保存 |
|---|---|---|
| R0–R3 | 前 4 個參數；R0（與 R1）放回傳值 | 呼叫者（被呼叫函式可隨意使用） |
| R4–R11 | 一般變數 | **被呼叫者**：用了就必須 `push` / `pop` 還原 |
| R12（IP） | 暫存 | 呼叫者 |
| R13（SP） | 堆疊指標，函式邊界需 **8-byte 對齊** | — |
| R14（LR） | 返回位址 | 會呼叫其他函式時要保存 |
| R15（PC） | 程式計數器 | — |

- 第 5 個以後的參數放在**堆疊**上
- 64-bit 回傳值用 R0:R1；大結構透過呼叫者提供的記憶體回傳
- 硬體中斷壓棧剛好保存 R0–R3、R12、LR、PC、xPSR —— **正是 AAPCS 中「呼叫者保存」的那組**，所以 ISR 可以是一般的 C 函式

> 設計啟示：參數不超過 4 個時全部用暫存器傳遞，效率最好；參數多時改傳結構指標。

## 4. 實例：C 與組合語言對照 🟡

以下為 `arm-none-eabi-gcc -mcpu=cortex-m4 -mthumb -O2` 的實際輸出。

### 4.1 最簡單的函式

```c
uint32_t add(uint32_t a, uint32_t b) { return a + b; }
```

```asm
add:
    add   r0, r1        @ a 在 r0、b 在 r1，結果放回 r0
    bx    lr            @ 返回
```

### 4.2 寫入周邊暫存器

```c
#define GPIOA_BSRR (*(volatile uint32_t *)0x40020018u)
void led_on(void) { GPIOA_BSRR = 1u << 5; }
```

```asm
led_on:
    ldr   r3, [pc, #4]  @ 從常數池載入 0x40020000（GPIOA 基底）
    movs  r2, #32       @ 1u << 5 在編譯期就算好了 = 32
    str   r2, [r3, #24] @ 寫入 基底 + 0x18 = BSRR
    bx    lr
    .word 0x40020000    @ 常數池
```

觀察：**一條 `str` 指令** —— 這就是為什麼 BSRR 寫入是原子的。

### 4.3 `volatile` 的差別（第 04 章練習的答案）

```c
int flag;            void wait_plain(void)    { while (!flag) {} }
volatile int vflag;  void wait_volatile(void) { while (!vflag) {} }
```

```asm
wait_plain:
    ldr   r3, [pc, #8]  @ 取得 flag 的位址
    ldr   r3, [r3, #0]  @ 只讀「一次」flag
    cbnz  r3, 1f        @ 不為 0 就返回
0:  b.n   0b            @ 否則：原地無窮迴圈！再也不會重新讀取
1:  bx    lr

wait_volatile:
    ldr   r2, [pc, #8]
0:  ldr   r3, [r2, #4]  @ 每次迴圈都重新讀取 vflag
    cmp   r3, #0
    beq.n 0b
    bx    lr
```

這就是「沒有 `volatile` 時 ISR 改了旗標，主程式卻永遠卡住」的真正原因。

### 4.4 迴圈

```c
uint32_t sum(const uint32_t *p, uint32_t n) {
    uint32_t s = 0;
    for (uint32_t i = 0; i < n; i++) s += p[i];
    return s;
}
```

```asm
sum:
    cbz   r1, 2f                 @ n == 0 → 直接回傳 0
    subs  r3, r0, #4             @ r3 = p - 1（配合下面的前遞增定址）
    add.w r1, r3, r1, lsl #2     @ r1 = 結束位址（n * 4）
    movs  r0, #0                 @ s = 0
1:  ldr.w r2, [r3, #4]!          @ r3 += 4，再載入 *r3（前遞增定址）
    cmp   r3, r1
    add   r0, r2                 @ s += p[i]
    bne.n 1b
    bx    lr
2:  mov   r0, r1
    bx    lr
```

觀察：編譯器把索引 `i` 完全消掉，改成**指標遞增**——不需要手動做這種最佳化。

### 4.5 超過 4 個參數

```c
extern uint32_t ext6(uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t);
uint32_t call6(void) { return ext6(1, 2, 3, 4, 5, 6) + 1; }
```

```asm
call6:
    push  {lr}                   @ 會呼叫其他函式 → 保存返回位址
    movs  r3, #5
    sub   sp, #12                @ 預留堆疊空間（保持 8-byte 對齊）
    movs  r2, #6
    strd  r3, r2, [sp]           @ 第 5、6 個參數放到堆疊
    movs  r1, #2
    movs  r3, #4
    movs  r2, #3
    movs  r0, #1                 @ 前 4 個參數放 r0–r3
    bl    ext6
    adds  r0, #1                 @ 回傳值 + 1
    add   sp, #12
    ldr.w pc, [sp], #4           @ 彈出原本的 LR 到 PC = 返回
```

### 4.6 `count++` 為什麼不是原子操作

```asm
    ldr   r3, [r2]      @ 1. 讀
    adds  r3, #1        @ 2. 改   ← 中斷若在這裡發生，且 ISR 也修改 count
    str   r3, [r2]      @ 3. 寫      → ISR 的修改會被這一行覆蓋
```

## 5. 工具 🟡

| 工具 | 用法 |
|---|---|
| **Compiler Explorer（godbolt.org）** | 線上即時對照 C 與組合語言，可選 ARM GCC、Clang 與最佳化等級 |
| `arm-none-eabi-objdump -d -S firmware.elf` | 反組譯，`-S` 交錯顯示原始碼（需 `-g`） |
| `arm-none-eabi-gcc -S -O2 file.c` | 產生 `.s` 組合語言檔 |
| `arm-none-eabi-addr2line -e firmware.elf 0x08001A2C` | 位址 → 原始碼行號 |
| `arm-none-eabi-nm --size-sort -S` | 符號大小排序 |
| IDE 的 Disassembly 視窗 | 除錯時逐條指令執行（`stepi`） |
| Ghidra | 逆向工程（分析沒有原始碼的韌體，資安領域常用） |

## 6. 從 HardFault 推理原因 🔴

假設 HardFault Handler 記錄到 `PC = 0x080012A6`、`CFSR` 顯示 **PRECISERR + BFARVALID**、`BFAR = 0x00000010`：

```bash
arm-none-eabi-objdump -d -S firmware.elf | grep -B8 "80012a6:"
```

```asm
 sensor_read():
     return dev->bus->read(...);
 80012a4:  ldr  r3, [r0, #0]     @ r3 = dev->bus
 80012a6:  ldr  r3, [r3, #16]    @ 讀取 bus + 16 → 出錯
```

推理：BFAR = 0x10 = 0 + 16 → `r3`（`dev->bus`）是 **NULL**，程式在讀 `bus` 結構中偏移 16 的函式指標時出錯。根本原因：`dev` 沒有初始化 `bus` 就被使用。

| 線索 | 意義 |
|---|---|
| BFAR / MMFAR 是很小的值（如 0x10） | NULL 指標 + 結構成員偏移 |
| PC 是偶數位址或落在 RAM / 無效區域 | 函式指標損壞、堆疊上的返回位址被覆寫 |
| UFSR 的 INVSTATE | 跳到 Thumb bit 為 0 的位址（函式指標錯誤） |
| UFSR 的 UNALIGNED | 未對齊存取（`packed` 結構、強制轉型） |
| 堆疊中的 LR 指向奇怪的位置 | 堆疊溢位或緩衝區溢位覆蓋返回位址 |

## 7. 什麼時候真的要寫組合語言 🔴

| 情境 | 現代做法 |
|---|---|
| 啟動程式 | 多數已改用 C（如本書第 09 章） |
| Context Switch（PendSV） | 仍用組合語言（RTOS 已寫好） |
| 特殊指令（`wfi`、`dsb`、`rev`、`clz`） | 用 **CMSIS 內建函式**：`__WFI()`、`__DSB()`、`__REV()`、`__CLZ()` |
| DSP 最佳化 | 用 **CMSIS-DSP** 或編譯器 intrinsic（`__SMLAD`） |
| 精準週期延遲 | 少數情況用 inline asm |

```c
// GCC inline assembly 範例：讀取 PRIMASK
static inline uint32_t get_primask(void) {
    uint32_t r;
    __asm volatile ("mrs %0, primask" : "=r"(r));
    return r;
}
```

原則：**優先用 CMSIS 函式與 C，組合語言只在無法避免時使用**。

## 8. RISC-V 對照 🟡

| 概念 | ARM Cortex-M | RISC-V（RV32） |
|---|---|---|
| 參數暫存器 | r0–r3 | a0–a7（8 個） |
| 回傳值 | r0 | a0 |
| 返回位址 | lr | ra |
| 返回指令 | `bx lr` | `ret`（即 `jalr x0, ra, 0`） |
| 載入 / 儲存 | `ldr` / `str` | `lw` / `sw` |
| 堆疊指標 | sp（r13） | sp（x2） |

概念相通，學會一種，另一種一週內就能上手。

## 對照你的軟體經驗

| 韌體觀念 | 你熟悉的類比 | 差異（要小心的地方） |
|---|---|---|
| 反組譯 | 用 ILSpy / dnSpy 看 C# 編譯後的 IL | 這裡看到的是 CPU 真正執行的指令 |
| 呼叫慣例 | 函式簽章與參數傳遞 | 決定參數在哪個暫存器、誰負責保存 |
| HardFault + addr2line | 例外的 stack trace | 要自己從暫存器還原，沒有現成的 stack trace |

## 動手練習

> 標示【PC】只需電腦；標示【板】需要開發板。做完再看面試題，記憶效果更好。

1. **【PC】Compiler Explorer**：把本章第 4 節的範例貼到 godbolt.org（選 ARM GCC、`-O2 -mcpu=cortex-m4`），再改成 `-O0` 與 `-mcpu=cortex-m0plus`，比較指令數量與差異（例如 M0+ 的除法變成呼叫 `__aeabi_uidiv`）。
2. **【PC】看懂自己的程式**：對任何一個你編譯過的韌體（例如第 11 章的 blinky）執行 `objdump -d -S`，逐行解釋 `main` 與 `SysTick_Handler` 的每條指令。
3. **【板】stepi**：在除錯器中對 `count++` 用 `stepi` 單步執行，觀察 r3 的值如何變化。
4. **【板】HardFault 偵探**：請朋友在你的程式裡藏一個 NULL 指標或陣列越界 bug，只靠 HardFault 記錄的 PC、CFSR、BFAR 與反組譯找出它。

---

## 面試常問

### Q1. ARM Cortex-M 函式呼叫時參數如何傳遞？哪些暫存器需要保存？

依 AAPCS：前 4 個參數放 R0–R3，其餘放堆疊；回傳值放 R0（64-bit 用 R0:R1）。R0–R3、R12 由呼叫者保存（被呼叫函式可隨意使用）；R4–R11 由被呼叫者保存（用到就 `push`/`pop`）；會呼叫其他函式時要保存 LR。函式邊界的堆疊需 8-byte 對齊。

### Q2. 為什麼 Cortex-M 的 ISR 可以用一般 C 函式撰寫？

硬體進入例外時自動壓棧 R0–R3、R12、LR、PC、xPSR，正好是 AAPCS 中「呼叫者保存」的暫存器；ISR 作為一般 C 函式會自行保存它用到的 R4–R11。LR 被設為特殊的 EXC_RETURN 值，執行 `bx lr` 時硬體辨識並自動出棧返回。

### Q3. `count++` 在組合語言中是幾條指令？為什麼不是原子操作？

在記憶體中的變數通常是 `ldr`、`add`、`str` 三條指令（讀-改-寫）。中斷可能在任兩條之間發生，若 ISR 也修改同一變數，其更新會被最後的 `str` 覆蓋。解法：關中斷、LDREX/STREX、C11 atomics。

### Q4. 什麼是 Literal Pool？

Thumb 指令無法在單一指令中放入任意 32-bit 常數，編譯器把常數（如周邊位址）放在函式附近的資料區，再用 PC 相對定址的 `ldr` 載入。另一種方式是 `movw` + `movt` 兩條指令組合。

### Q5. HardFault 記錄到 BFAR = 0x0000000C，最可能的原因是什麼？

存取位址 0x0C 非常接近 0，最可能是 **NULL 指標**解參考，並存取了結構偏移 12 的成員。用 HardFault 記錄的 PC 搭配反組譯，找出是哪個指標為 NULL。

### Q6. 如何確認編譯器有沒有把某個迴圈最佳化掉？

看反組譯：用 `objdump -d -S` 或 Compiler Explorer 檢查迴圈是否存在、每次迭代是否重新 `ldr`；或在除錯器中單步執行。也可以比較不同最佳化等級的輸出。

## 過時技術（知道就好）

- **ARM（32-bit）指令集與 Thumb 切換**：舊的 ARM7/ARM9 需要在 ARM 與 Thumb 模式間切換；Cortex-M 只支援 Thumb。
- **手寫組合語言做一般最佳化**：現代編譯器通常比手寫更好，應優先使用 CMSIS 函式與編譯器 intrinsic。

## 本章回顧

- 會讀就好：`ldr`/`str`、運算、`cmp` + 分支、`push`/`pop`、`bl`/`bx lr`
- AAPCS：R0–R3 傳參數，R4–R11 被呼叫者保存，堆疊 8-byte 對齊
- 用反組譯驗證 `volatile`、原子性、最佳化結果
- HardFault：PC + CFSR + BFAR + 反組譯 = 找到根因
- 特殊指令優先用 CMSIS 內建函式
