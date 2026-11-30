# ALCOM Unofficial

基于 [ALCOM v1.1.10](https://github.com/vrc-get/vrc-get/releases/tag/gui-v1.1.10) 的非官方分支，由 [PeizLab](https://github.com/PeizLab) 维护。主要改进的是 Unity 工程多了以后，怎么找、怎么分组。

- 列表和网格视图都支持分组、星标收藏和未分组。可以拖动分组，也可以用菜单置顶或置底。
- 工程可以写备注、加标签。搜索范围可选「全部」「工程名」「备注」「标签」。搜索时自动展开有结果的分组，清空后恢复原来的折叠状态。
- 快捷菜单可以把工程移到另一组。需要同时加入多个分组时，在「编辑标签和分组」里多选。
- 可以隐藏工程名和路径，开关和分组状态会在重启后恢复。列表和网格沿用官方排序控件。
- 软件包和存储库也可以加星、写备注、加入多个分类。条目菜单可直接勾选分类，自建分类的「添加条目」支持搜索和多选。
- 工程管理页可以按来源仓库显示软件包。切换采用来源后，后续安装和更新优先使用所选仓库。已安装的软件包只在当前工程重装。

## 下载和更新

前往 [PeizLab 的 Releases](https://github.com/PeizLab/alcom-mod/releases/latest) 下载 Windows 免安装版。解压后运行 `ALCOM.exe`。版本号中的 `r3` 是本分支的修订号。

软件发现新版后会显示更新日志。点「更新并重启」会下载、验签、替换当前程序并重新启动。目录不可写或自动更新失败时，可以从弹窗打开发布页手动下载。升级会继续读取已有的项目和设置。

## 反馈群

<img src="docs/feedback-qq.jpg" alt="ALCOM 非官方版 QQ 反馈群二维码" width="280">

[点击加群](https://qm.qq.com/q/qUBYevTL7q)

## 免责声明

本版本由 PeizLab 独立维护。ALCOM 上游项目和 VRChat 官方均未发布或背书此版本。本软件按 MIT 许可证约定以现状提供，相关担保和责任条款见 [LICENSE](LICENSE)。改版相关问题请向本仓库或上方反馈群反馈。

本分支使用 [MIT 许可证](LICENSE)。ALCOM 图标使用 [CC BY 4.0](vrc-get-gui/icon-LICENSE)，原作署名为 lilxyzw、anatawa12 和其他贡献者。

---


`vrc-get`
====

[![GitHub deployments][shields-github-deploy]][release-vrc-get]
[![crates.io deployments][shields-crates-io-deploy]][crates-io-vrc-get]
[![Github latest][shields-github-version]][release-vrc-get]
[![crates.io latest][shields-crates-io-version]][crates-io-vrc-get]
[![Homebrew Version][shields-homebrew-version]][homebrew-vrc-get]
[![MacPorts Version][shields-macports-vrc-get]][macports-vrc-get]
[![Scoop Version][shields-scoop-version]][scoop-vrc-get]
[![AUR Version][shields-aur-version]][aur-vrc-get]
[![WinGet Version][shields-winget-version]][winget-vrc-get]

Open Source command line client of VRChat Package Manager, 
the main feature of VRChat Creator Companion (VCC), which supports Windows, Linux, and macOS.

<small>This project is developed by community, not by VRChat.</small>

## Goals

### Initial goals

- Provide an open source command line client of VRChat Package Manager.
- Provide more functionality for VPM than official vpm commands can do.

### Additional goals since 2024
- Provide a better cross-platform Creator Companion

## Commands

For more details, please see --help

- [x] `vrc-get install [pkg] [version]` (with alias `vrc-get i [pkg] [version]` and `vrc-get resolve`) 
  install package to your project
- [x] `vrc-get remove [pkg]` (with alias `vrc-get rm [pkg]`) remove package from your project
- [x] `vrc-get outdated` list outdated packages in your project
- [x] `vrc-get upgrade [pkg] [version]` upgrade package(s) in your project
- [x] `vrc-get search <query...>` search package in installed repositories in your PC
- [x] `vrc-get repo list` list installed repositories in your PC
- [x] `vrc-get repo add <url> [NAME]` add repository into your PC
- [x] `vrc-get repo remove <name or url>` remove repository from your PC
- [x] `vrc-get repo cleanup` cleanup repo cache
- [x] `vrc-get repo packages <NAME|url>` list packages in specified repository

## Installation

### Using homebrew

If you're using [Homebrew], you can easily install vrc-get.

```
brew install vrc-get
```

### Using MacPorts

If you're using [MacPorts], you can easily install vrc-get with MacPorts.

```
sudo port install vrc-get
```

### Using winget

If you're using modern Windows, you can install vrc-get with [winget].

```pwsh
winget install anatawa12.vrc-get
```

### Using scoop

<!-- TODO: update when published to official repository -->

If you're using [scoop], you can install vrc-get from a scoop bucket.

```
scoop bucket add xrtools "https://github.com/babo4d/scoop-xrtools"
scoop install vrc-get
```

### Using PKGBUILD from AUR

If you're using Arch Linux, you can install vrc-get from Arch User Repository.
Please use your favorite AUR helpers.

```
yay -S vrc-get
```

### Using `cargo binstall`

If you have [`cargo binstall`][cargo-binstall], installing with cargo binstall is an easy & fast way to install vrc-get.
Cargo binstall will download & install prebuilt vrc-get from GitHub.

```bash
cargo binstall vrc-get
```

### Using `cargo`

If you have [cargo], installing with cargo is an easy way to install vrc-get.

```bash
cargo install vrc-get
```

### Prebuilt binaries

There are prebuilt binaries on the [release][release-vrc-get] page.

Download the executable file for your platform and place it anywhere you want.
There are no additional requirements for these binaries. All binaries are compiled statically as possible.

For Linux, it's actually a static linked executable.

For Windows, only `bcrypt.dll`, `ntdll.dll`, `kernel32.dll`, `advapi32.dll`, `ws2_32.dll`, `secur32.dll`, 
and `crypt32.dll`, which is builtin dlls, are dynamically linked.

For macOS, only `Security.framework`, `CoreFoundation.framework`, `libiconv.2.dylibs`, and `libSystem.B.dylibs`, 
which are macOS-builtin dylibs, are dynamically linked.

### For GitHub Actions

To use this tool to resolve(install) vpm dependencies, you have to use 
[`anatawa12/sh-actions/resolve-vpm-packages@master`][resolve-vpm-packages].

To use other commands, you have to install `vpm-get` via [`anatawa12/sh-actions/setup-vrc-get@master`][setup-vrc-get].

For more details, please refer to README for each action.

## GUI version of vrc-get

Since late February 2024, an experimental gui version of vrc-get has been available.
See [README of ALCOM][alcom] for more details.

[shields-github-deploy]: https://img.shields.io/github/deployments/anatawa12/vrc-get/master%20branch?label=github%20deployment
[shields-crates-io-deploy]: https://img.shields.io/github/deployments/anatawa12/vrc-get/crates.io?label=crates.io%20deployment
[shields-github-version]: https://img.shields.io/github/v/release/anatawa12/vrc-get
[shields-crates-io-version]: https://img.shields.io/crates/v/vrc-get
[shields-aur-version]: https://img.shields.io/aur/version/vrc-get
[shields-homebrew-version]: https://img.shields.io/homebrew/v/vrc-get
[shields-macports-vrc-get]: https://img.shields.io/macports/v/vrc-get
[shields-scoop-version]: https://img.shields.io/scoop/v/vrc-get?bucket=https%3A%2F%2Fgithub.com%2Fbabo4d%2Fscoop-xrtools
[shields-winget-version]: https://img.shields.io/winget/v/anatawa12.vrc-get

[cargo]: https://github.com/rust-lang/cargo/
[cargo-binstall]: https://github.com/cargo-bins/cargo-binstall#cargo-binaryinstall
[Homebrew]: https://brew.sh
[MacPorts]: https://www.macports.org
[scoop]: https://scoop.sh
[winget]: https://learn.microsoft.com/windows/package-manager/

[alcom]: ./vrc-get-gui/README.md

[release-vrc-get]: https://github.com/anatawa12/vrc-get/releases/latest
[resolve-vpm-packages]: https://github.com/anatawa12/sh-actions/tree/master/resolve-vpm-packages
[setup-vrc-get]: https://github.com/anatawa12/sh-actions/tree/master/setup-vrc-get

[crates-io-vrc-get]: https://crates.io/crates/vrc-get
[aur-vrc-get]: https://aur.archlinux.org/packages/vrc-get
[homebrew-vrc-get]: https://formulae.brew.sh/formula/vrc-get
[macports-vrc-get]: https://ports.macports.org/port/vrc-get
[scoop-vrc-get]: https://github.com/babo4d/scoop-xrtools/blob/master/bucket/vrc-get.json
[winget-vrc-get]: https://github.com/microsoft/winget-pkgs/tree/master/manifests/a/anatawa12/vrc-get

## Contribution

- For how to contribute vrc-get: [CONTRIBUTING.md](CONTRIBUTING.md)
- For how to contribute localization to ALCOM (vrc-get-gui): [vrc-get-gui/CONTRIBUTING.md](vrc-get-gui/CONTRIBUTING.md) (**Please read [CONTRIBUTING.md#configuration-requirements](CONTRIBUTING.md#configuration-requirements) first before you read [vrc-get-gui/CONTRIBUTING.md](vrc-get-gui/CONTRIBUTING.md)!**)
