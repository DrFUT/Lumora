//! MyCinema · 播放一期（T3.3）—— **`PlayerAdapter` 抽象边界**（Rust 侧）
//!
//! 定位（授权 `C-6` ／ `SCOPE_DECISION §3.1` ／ `D-4`）：
//!   `Work → PlayableLocation → **PlayerAdapter** → PotPlayerAdapter → PotPlayer`
//!
//! ★★ **本文件存在的唯一理由 —— 落实 `D-4` 的抽象边界**：
//!   `SCOPE_DECISION §3.1` 明写「业务代码**只依赖 `PlayerAdapter`**，⛔ 不得出现直接调用
//!   PotPlayer 的分支」；`ADR-0012:60` 已否决「不抽象、直接调 PotPlayer」（= 耦合，
//!   未来加后端要重写调用点）。
//!   ⇒ 调用方（`lib.rs` 的 `play_launch`）**只**面向本文件的抽象类型，
//!     对「到底是 PotPlayer 还是别的播放器」**零感知**。
//!
//! ★★ **为什么不是 trait 对象（`dyn`）而是 enum 分发**：
//!   - 一期**只有一个实现**（`PotPlayerAdapter`）；`PlayerAdapter` 用 `trait` 需要
//!     `Box<dyn>` 或泛型参数，会把「只有一个实现」的成本提前摊到调用面上。
//!   - 本项目 Rust 侧**零外部依赖**（`X-2`：⛔ 不引入 sqlite / 不加 crate）——
//!     用 enum 分发可保持「无 `dyn`、无 `Box`、无泛型传染」的最小形态。
//!   - ⚠ **本取舍不改语义**：调用方依然**只依赖抽象**（`PlayerAdapter::discover` /
//!     `PlayerAdapter::launch`），⛔ 不出现 `PotPlayer` 字样于业务路径。
//!     二期若新增实现，只需给 enum 加一个变体 ＋ 一个分支 —— **不是改造调用链**（`ADR-0012:70-71`）。
//!
//! ⛔ 本文件**不做**：播放器控制（播放/暂停/停止/快进）、进度读取、窗口行为管理、内嵌播放器。

use std::path::{Path, PathBuf};

use crate::player::PotPlayerAdapter;

/* ------------------------------------------------------------------ 抽象 */

/// **发现结果**（与具体播放器无关 —— 由 `PlayerAdapter` 产出）。
pub enum Discover {
    /// 命中：拿到可执行文件路径 ＋ 命中级别（`via` 仅供排障，⛔ 不进契约）
    Found { path: PathBuf, via: &'static str },
    /// 全部发现手段**均未命中** ⇒ 调用方回 `PLAYBACK_PLAYER_NOT_FOUND`
    NotFound,
}

/// **启动结果**（与具体播放器无关）。
pub enum Launch {
    /// 进程已拉起
    Started(std::process::Child),
    /// 已得 exe 路径但**启动失败** ⇒ 调用方回 `PLAYBACK_START_FAILED`
    Failed(String),
}

/// **播放器适配器抽象** —— 一期唯一实现 = `PotPlayerAdapter`（`D-4`）。
///
/// ★ 调用方（`lib.rs`）**只**通过本枚举访问播放器能力；
///   ⛔ 不得在业务代码里直接 `use crate::player::launch_potplayer` 之类。
///
/// ★ 两件事（`SCOPE_DECISION §3.2` 的「做」三步收敛为两接口）：
///   ① `discover()` —— 检测播放器、得到 executable path
///   ② `launch()`   —— 传入 `PlayableLocation.uri` 启动
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlayerAdapter {
    /// 一期唯一实现：PotPlayer（`IPC-8` / `Q-B11`）
    PotPlayer,
}

impl PlayerAdapter {
    /// 一期**唯一**的适配器实例（当前 = PotPlayer）。
    ///
    /// ★ 二期新增播放器时，这里改成「按配置/按偏好选择」—— 调用面不变。
    pub fn active() -> Self {
        PlayerAdapter::PotPlayer
    }

    /// 一期实现的稳定标识（写 `playback_state.player` 用；授权 `§2.4`，阶段 4 消费）。
    #[allow(dead_code)]
    pub fn id(&self) -> &'static str {
        match self {
            PlayerAdapter::PotPlayer => PotPlayerAdapter::ID,
        }
    }

    /// **① 发现**：三级（① 手动配置 → ② 卸载信息 → ③ 路径扫描）。
    ///
    /// ★ `manual` 由调用方从配置文件读出后传入（⛔ 本层不读文件 —— 保持纯粹）。
    pub fn discover(&self, manual: Option<&Path>) -> Discover {
        match self {
            PlayerAdapter::PotPlayer => PotPlayerAdapter::discover(manual),
        }
    }

    /// **② 启动**：用播放器打开 `uri`（**仅启动，不控制**）。
    ///
    /// ★ `uri` 由 TS 侧产出（授权 `IPC-1`）；本层**不解释 / 不拼接 / 不校验**。
    pub fn launch(&self, exe: &Path, uri: &str) -> Launch {
        match self {
            PlayerAdapter::PotPlayer => PotPlayerAdapter::launch(exe, uri),
        }
    }

    pub(crate) fn launch_args(&self, uri: &str) -> Result<Vec<String>, String> {
        match self {
            PlayerAdapter::PotPlayer => PotPlayerAdapter::launch_args(uri),
        }
    }

    pub(crate) fn launch_with_args(&self, exe: &Path, args: &[String]) -> Launch {
        match self {
            PlayerAdapter::PotPlayer => PotPlayerAdapter::launch_with_args(exe, args),
        }
    }
}
