#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
MyCinema · schema 验收脚本（P9 Step 1）

用 Python 内置 sqlite3 空跑 src-tauri/migrations/0001_init.sql，
验证：语法 / 外键 / 枚举 CHECK / 部分唯一索引 / FTS5 触发器。

用法：
  python tools/schema_check.py

退出码 0 = 全通过；非 0 = 有失败项。
"""

import os
import sqlite3
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIGRATION = os.path.join(ROOT, "src-tauri", "migrations", "0001_init.sql")

fails = []
oks = []


def ok(msg):
    oks.append(msg)
    print(f"  [PASS] {msg}")


def fail(msg):
    fails.append(msg)
    print(f"  [FAIL] {msg}")


def expect_raises(label, fn, want="IntegrityError"):
    """期望某操作被约束拒绝。"""
    try:
        fn()
    except sqlite3.IntegrityError:
        ok(f"{label} —— 被约束拒绝（正确）")
        return
    except Exception as e:  # noqa: BLE001
        fail(f"{label} —— 抛了非预期异常 {type(e).__name__}: {e}")
        return
    fail(f"{label} —— 竟然成功了，约束没生效（应抛 {want}）")


def main():
    if not os.path.exists(MIGRATION):
        print(f"找不到迁移文件：{MIGRATION}")
        return 2

    print("== 1. 空跑迁移 ==")
    con = sqlite3.connect(":memory:")
    con.execute("PRAGMA foreign_keys = ON")
    script = open(MIGRATION, encoding="utf-8").read()
    try:
        con.executescript(script)
    except Exception as e:  # noqa: BLE001
        print(f"  [FAIL] 迁移执行失败：{type(e).__name__}: {e}")
        return 2
    ok("0001_init.sql 空跑通过（无语法错误）")

    print("\n== 2. 结构清点 ==")
    tables = [r[0] for r in con.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    idxs = [r[0] for r in con.execute(
        "SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    trigs = [r[0] for r in con.execute(
        "SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name")]
    print(f"  表 {len(tables)}：{', '.join(tables)}")
    print(f"  索引 {len(idxs)} / 触发器 {len(trigs)}")

    required = ["asset", "artwork", "source", "library", "work", "work_asset",
                "metadata", "work_metadata", "season", "episode", "person",
                "credit", "media_file", "channel", "collection", "collection_item",
                "user_list", "user_list_item", "playback_state", "play_history"]
    missing = [t for t in required if t not in tables]
    if missing:
        fail(f"缺表：{missing}")
    else:
        ok(f"20 张业务表齐全（含 6 张核心表）")

    for vt in ["fts_work", "fts_person", "fts_collection"]:
        if vt in tables:
            ok(f"FTS5 虚表 {vt} 存在")
        else:
            fail(f"FTS5 虚表 {vt} 缺失")

    print("\n== 3. 外键完整性 ==")
    fk = con.execute("PRAGMA foreign_key_check").fetchall()
    if fk:
        fail(f"foreign_key_check 报错：{fk}")
    else:
        ok("PRAGMA foreign_key_check 干净")

    print("\n== 4. 写入一条最小真实链路 ==")
    now = 1700000000
    try:
        con.execute("INSERT INTO asset(id,kind,origin,source_hash,status,created_at,updated_at)"
                    " VALUES (1,'poster','tmdb','h1','ready',?,?)", (now, now))
        con.execute("INSERT INTO asset(id,kind,origin,source_hash,status,created_at,updated_at)"
                    " VALUES (2,'backdrop','tmdb','h2','ready',?,?)", (now, now))
        con.execute("INSERT INTO source(id,kind,name,created_at,updated_at)"
                    " VALUES (1,'local','本地',?,?)", (now, now))
        con.execute("INSERT INTO library(id,source_id,name,root_path,created_at,updated_at)"
                    " VALUES (1,1,'电影 4K','/movies',?,?)", (now, now))
        con.execute("INSERT INTO work(id,kind,title,year,poster_asset_id,backdrop_asset_id,"
                    " created_at,updated_at) VALUES (1,'movie','测试片',2024,1,2,?,?)", (now, now))
        con.execute("INSERT INTO work_asset(work_id,asset_id,role,is_primary,created_at)"
                    " VALUES (1,1,'poster',1,?)", (now,))
        con.execute("INSERT INTO channel(id,name,kind,sort_order,created_at,updated_at)"
                    " VALUES ('movie','电影','system',1,?,?)", (now, now))
        con.execute("INSERT INTO collection(id,name,type,source,channel_id,created_at,updated_at)"
                    " VALUES (1,'高分电影','theme','rule','movie',?,?)", (now, now))
        con.execute("INSERT INTO collection_item(collection_id,work_id,added_at) VALUES (1,1,?)", (now,))
        con.execute("INSERT INTO media_file(id,source_id,library_id,rel_path,file_name,work_id,"
                    " version_label,added_at,updated_at)"
                    " VALUES (1,1,1,'a.mkv','a.mkv',1,'4K HDR',?,?)", (now, now))
        con.execute("INSERT INTO playback_state(media_file_id,work_id,position_sec,duration_sec,"
                    " last_played_at,updated_at) VALUES (1,1,120.5,7200,?,?)", (now, now))
        con.execute("INSERT INTO play_history(id,media_file_id,work_id,started_at,created_at)"
                    " VALUES (1,1,1,?,?)", (now, now))
        con.execute("INSERT INTO user_list(id,kind,name,created_at,updated_at)"
                    " VALUES (1,'favorite','我的收藏',?,?)", (now, now))
        con.execute("INSERT INTO user_list_item(user_list_id,work_id,added_at) VALUES (1,1,?)", (now,))
        con.commit()
        ok("work → work_asset → asset / media_file → playback_state 全链路写入成功")
    except Exception as e:  # noqa: BLE001
        fail(f"最小链路写入失败：{type(e).__name__}: {e}")
        return 2

    print("\n== 5. 约束是否真的生效 ==")
    expect_raises("work.kind 非法值（'cartoon'）", lambda: con.execute(
        "INSERT INTO work(id,kind,title,created_at,updated_at) VALUES (99,'cartoon','x',1,1)"))
    expect_raises("collection.type 非法值", lambda: con.execute(
        "INSERT INTO collection(id,name,type,source,created_at,updated_at) VALUES (99,'x','bogus','manual',1,1)"))
    expect_raises("collection.source 非法值", lambda: con.execute(
        "INSERT INTO collection(id,name,type,source,created_at,updated_at) VALUES (99,'x','list','bogus',1,1)"))
    expect_raises("channel.kind 非法值", lambda: con.execute(
        "INSERT INTO channel(id,name,kind,created_at,updated_at) VALUES ('z','z','bogus',1,1)"))
    expect_raises("asset 去重唯一索引（同 origin + source_hash）", lambda: con.execute(
        "INSERT INTO asset(id,kind,origin,source_hash,created_at,updated_at)"
        " VALUES (50,'poster','tmdb','h1',1,1)"))
    expect_raises("work_asset 每角色仅一张主图（部分唯一索引）", lambda: con.execute(
        "INSERT INTO work_asset(work_id,asset_id,role,is_primary,created_at) VALUES (1,2,'poster',1,1)"))
    expect_raises("collection.channel_id 外键无效", lambda: con.execute(
        "INSERT INTO collection(id,name,channel_id,created_at,updated_at) VALUES (98,'x','nope',1,1)"))
    expect_raises("playback_state 绑定不存在的文件", lambda: con.execute(
        "INSERT INTO playback_state(media_file_id,work_id,updated_at) VALUES (9999,1,1)"))

    print("\n== 6. 同一角色可有多张非主图（ADR-0001 的核心） ==")
    try:
        con.execute("INSERT INTO asset(id,kind,origin,source_hash,created_at,updated_at)"
                    " VALUES (3,'poster','tmdb','h3',1,1)")
        con.execute("INSERT INTO work_asset(work_id,asset_id,role,is_primary,created_at)"
                    " VALUES (1,3,'poster',0,1)")
        con.commit()
        ok("poster 角色下挂了第 2 张图（非主图）—— 换海报时旧图不会被丢")
    except Exception as e:  # noqa: BLE001
        fail(f"非主图写入失败：{type(e).__name__}: {e}")

    print("\n== 7. 级联删除 ==")
    try:
        con.execute("DELETE FROM work WHERE id = 1")
        con.commit()
        n = con.execute("SELECT COUNT(*) FROM work_asset WHERE work_id = 1").fetchone()[0]
        if n == 0:
            ok("删除 work 级联清掉 work_asset")
        else:
            fail(f"级联未生效，work_asset 仍有 {n} 行")
        n2 = con.execute("SELECT COUNT(*) FROM playback_state WHERE work_id = 1").fetchone()[0]
        if n2 == 0:
            ok("删除 work 级联清掉 playback_state")
        else:
            fail(f"级联未生效，playback_state 仍有 {n2} 行")
    except Exception as e:  # noqa: BLE001
        fail(f"级联删除异常：{type(e).__name__}: {e}")

    print("\n== 8. FTS5 触发器同步 ==")
    try:
        con.execute("INSERT INTO work(id,kind,title,original_title,overview,keywords,"
                    " created_at,updated_at) VALUES (2,'movie','星际穿越','Interstellar',"
                    "'太空探索','bxcy 星际穿越',1,1)")
        con.commit()
        # ★ 默认 unicode61 分词器：中文连续字串是【一个 token】。
        #   整词命中 / 拼音首字母（keywords 列）命中可行；
        #   2 字子串（"星际"）不命中 —— 已记录为 Q-e，Rust 侧可注册自定义分词器解决。
        hit = con.execute(
            "SELECT count(*) FROM fts_work WHERE fts_work MATCH '星际穿越'").fetchone()[0]
        if hit == 1:
            ok("插入自动同步 fts_work（整词命中）")
        else:
            fail(f"fts_work 未同步，整词命中数 = {hit}")

        hit_kw = con.execute(
            "SELECT count(*) FROM fts_work WHERE fts_work MATCH 'bxcy'").fetchone()[0]
        if hit_kw == 1:
            ok("keywords 列拼音首字母命中（中文检索的设计意图）")
        else:
            fail(f"keywords 首字母未命中，命中数 = {hit_kw}")

        # keywords 也要一起改，否则旧词仍能从 keywords 命中（不是触发器的问题）
        con.execute("UPDATE work SET title = '盗梦空间', keywords = 'dmkj 盗梦空间' WHERE id = 2")
        con.commit()
        hit_old = con.execute(
            "SELECT count(*) FROM fts_work WHERE fts_work MATCH '星际穿越'").fetchone()[0]
        hit_new = con.execute(
            "SELECT count(*) FROM fts_work WHERE fts_work MATCH '盗梦空间'").fetchone()[0]
        if hit_old == 0 and hit_new == 1:
            ok("更新自动同步 fts_work（旧词失效、新词命中）")
        else:
            fail(f"更新同步异常：旧词 {hit_old} / 新词 {hit_new}")

        con.execute("DELETE FROM work WHERE id = 2")
        con.commit()
        hit_del = con.execute(
            "SELECT count(*) FROM fts_work WHERE fts_work MATCH '盗梦空间'").fetchone()[0]
        if hit_del == 0:
            ok("删除自动同步 fts_work")
        else:
            fail(f"删除未同步，仍命中 {hit_del}")
    except Exception as e:  # noqa: BLE001
        fail(f"FTS5 验证异常：{type(e).__name__}: {e}")

    print("\n== 9. 迁移不可变性（约定，非自动检查） ==")
    print("  约定：0001_init.sql 已发布即冻结；变更只能新增 0002_xxx.sql")

    print("\n" + "=" * 60)
    print(f"PASS {len(oks)} / FAIL {len(fails)}")
    if fails:
        for f in fails:
            print(f"  ✗ {f}")
    print("=" * 60)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
