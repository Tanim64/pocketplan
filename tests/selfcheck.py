# -*- coding: utf-8 -*-
"""End-to-end self-check for the Family Budget Planner.

Run:  python tests/selfcheck.py

It boots the server on port 8201, then verifies authentication, session
handling, CSRF protection, rate limiting, CRUD, validation, reports, CSV
export and persistence across a restart.
"""

import json
import os
import shutil
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.request

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8201
ROOT = "http://127.0.0.1:%d" % PORT
# Isolated data dir so running the checks never touches the demo database.
TEST_DATA_DIR = os.path.join(BASE, "data_test")
DB_PATH = os.path.join(TEST_DATA_DIR, "pocketplan.db")
DEMO_USER = "family"
DEMO_PASS = "Demo@2026"

problems = []


def say(*parts):
    print(" ".join(str(p) for p in parts))


def expect(condition, label, extra=""):
    say(("PASS " if condition else "FAIL ") + label, extra)
    if not condition:
        problems.append(label)


class Client:
    """Tiny HTTP client that keeps cookies, like a browser."""

    def __init__(self, send_csrf=True):
        self.cookies = {}
        self.send_csrf = send_csrf

    def _store(self, headers):
        for raw in headers.get_all("Set-Cookie") or []:
            first = raw.split(";")[0]
            if "=" not in first:
                continue
            key, value = first.split("=", 1)
            if value:
                self.cookies[key] = value
            else:
                self.cookies.pop(key, None)

    def request(self, method, path, body=None, extra_headers=None):
        data = json.dumps(body).encode() if body is not None else None
        headers = {"Content-Type": "application/json"}
        if self.send_csrf and method in ("POST", "PATCH", "DELETE"):
            headers["X-PocketPlan"] = "1"
        if self.cookies:
            headers["Cookie"] = "; ".join("%s=%s" % (k, v) for k, v in self.cookies.items())
        if extra_headers:
            headers.update(extra_headers)
        req = urllib.request.Request(ROOT + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                self._store(resp.headers)
                raw = resp.read()
                try:
                    return resp.status, json.loads(raw.decode())
                except ValueError:
                    return resp.status, raw
        except urllib.error.HTTPError as exc:
            self._store(exc.headers)
            raw = exc.read().decode("utf-8", "replace")
            try:
                return exc.code, json.loads(raw)
            except ValueError:
                return exc.code, {"raw": raw}

    def login(self, username, password):
        return self.request("POST", "/api/auth/login",
                            {"username": username, "password": password})

    def raw_get(self, path):
        headers = {"Cookie": "; ".join("%s=%s" % (k, v) for k, v in self.cookies.items())}
        req = urllib.request.Request(ROOT + path, headers=headers)
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status, resp.read(), resp.headers


def clear_attempts():
    """Drop the login-attempt history used by the rate-limit test."""
    for _ in range(20):
        try:
            conn = sqlite3.connect(DB_PATH, timeout=5)
            conn.execute("DELETE FROM login_attempts")
            conn.commit()
            conn.close()
            return True
        except sqlite3.OperationalError:
            time.sleep(0.2)
    return False


def start_server(env):
    return subprocess.Popen([sys.executable, os.path.join(BASE, "app.py")], cwd=BASE,
                            stdout=open(os.path.join(BASE, "_server.log"), "a", encoding="utf-8"),
                            stderr=subprocess.STDOUT, env=env)


def wait_ready():
    probe = Client()
    for _ in range(100):
        try:
            status, _ = probe.request("GET", "/api/health")
            if status == 200:
                return True
        except Exception:
            pass
        time.sleep(0.2)
    return False


def main():
    compile_result = subprocess.run([sys.executable, "-m", "py_compile", os.path.join(BASE, "app.py")],
                                    capture_output=True, text=True)
    expect(compile_result.returncode == 0, "python compiles", compile_result.stderr[-400:])
    if compile_result.returncode != 0:
        return

    data_dir = TEST_DATA_DIR
    if os.path.isdir(data_dir):
        shutil.rmtree(data_dir, ignore_errors=True)

    env = dict(os.environ, PP_NO_BROWSER="1", PORT=str(PORT), PP_DATA_DIR=TEST_DATA_DIR,
               PYTHONIOENCODING="utf-8")
    proc = start_server(env)
    try:
        expect(wait_ready(), "server starts")

        anon = Client()
        status, payload = anon.request("GET", "/api/health")
        expect(status == 200 and payload.get("auth_required"), "health is public but data-free", payload)

        # ---------- authentication ----------
        status, payload = anon.request("GET", "/api/state")
        expect(status == 401 and payload.get("need_login"), "state blocked without login", status)

        status, payload = anon.request("GET", "/api/auth/status")
        expect(status == 200 and payload["authenticated"] is False, "status shows logged out")
        expect(payload.get("demo_available") is True, "demo account advertised once")

        status, payload = anon.login(DEMO_USER, "wrong-password")
        expect(status == 401, "wrong password rejected", payload.get("error"))
        expect("ভুল" in (payload.get("error") or ""), "generic error message (no user enumeration)")

        clear_attempts()
        status, payload = anon.login(DEMO_USER, DEMO_PASS)
        expect(status == 200 and payload["user"]["username"] == DEMO_USER, "login succeeds", status)
        expect("pp_session" in anon.cookies, "session cookie issued")
        expect(payload["user"].get("pass_hash") is None, "no password hash in response")

        status, state = anon.request("GET", "/api/state")
        expect(status == 200, "state readable after login")
        keys = ["month", "income", "spent", "remaining", "safe_today", "categories", "members",
                "recurring", "reports", "health", "insights", "daily", "templates", "household",
                "money", "auth"]
        missing = [k for k in keys if k not in state]
        expect(not missing, "state has all keys", missing)
        expect(state["auth"]["user"]["username"] == DEMO_USER, "state carries current user")
        money_block = state["money"]
        expect(money_block["total"] == round(state["income"] - state["spent"] + state["savings"]["total"], 2),
               "money total = income - spent + savings", money_block["total"])
        expect(money_block["available_now"] == round(state["remaining"] + state["savings"]["total"], 2),
               "money available_now = remaining + savings")
        expect(len(state["members"]) == 4, "4 demo members")
        expect(len(state["recurring"]) == 4, "4 recurring templates")
        expect(len(state["reports"]["monthly"]) == 6, "6-month trend")
        expect(len(state["expenses"]) > 20, "synthetic history seeded", len(state["expenses"]))
        expect(all(e.get("member") for e in state["expenses"]), "expense rows carry member name")

        # ---------- CSRF ----------
        no_csrf = Client()
        no_csrf.cookies = dict(anon.cookies)
        no_csrf.send_csrf = False
        status, payload = no_csrf.request("POST", "/api/expenses",
                                          {"amount": 10, "category": "tea"})
        expect(status == 403, "POST without CSRF header blocked", status)

        # ---------- static & headers ----------
        for path in ["/", "/styles.css", "/app.js"]:
            status, body, headers = anon.raw_get(path)
            expect(status == 200 and len(body) > 100, "static " + path, len(body))
            expect("default-src 'self'" in (headers.get("Content-Security-Policy") or ""),
                   "CSP header on " + path)
        for path in ["/data/pocketplan.db", "/app.py", "/_check.py", "/start.bat", "/../app.py"]:
            try:
                anon.raw_get(path)
                expect(False, "blocked " + path)
            except urllib.error.HTTPError as exc:
                expect(exc.code == 404, "blocked " + path, exc.code)

        # ---------- expense CRUD ----------
        member_id = state["members"][0]["id"]
        status, created = anon.request("POST", "/api/expenses",
                                       {"amount": 37, "category": "transport", "note": "রিকশা",
                                        "member_id": member_id, "method": "বিকাশ"})
        expect(status == 201, "create expense", status)
        expect(created["saved"]["roundup"] == 3.0, "roundup computed")
        expect(abs(created["spent"] - state["spent"] - 37) < 1e-6, "spent increased")
        new_id = created["expenses"][0]["id"]
        expect(created["expenses"][0]["member"] == state["members"][0]["name"], "member attached")

        status, patched = anon.request("PATCH", "/api/expenses/%d" % new_id,
                                       {"amount": 80, "note": "রিকশা ২"})
        expect(status == 200 and patched["expenses"][0]["amount"] == 80, "patch expense")
        status, deleted = anon.request("DELETE", "/api/expenses/%d" % new_id)
        expect(status == 200 and abs(deleted["spent"] - state["spent"]) < 1e-6, "delete restores total")
        status, _ = anon.request("PATCH", "/api/expenses/999999", {"amount": 5})
        expect(status == 404, "missing expense 404")

        # ---------- validation ----------
        for body, label in [
            ({"amount": "abc", "category": "tea"}, "text amount"),
            ({"amount": -5, "category": "tea"}, "negative amount"),
            ({"amount": 0, "category": "tea"}, "zero amount"),
            ({"amount": 100, "category": "nope"}, "bad category"),
            ({"amount": 100, "category": "tea", "spent_on": "2026-13-45"}, "bad date"),
            ({"amount": 100, "category": "tea", "note": "x" * 400}, "long note"),
            ({"amount": 1e12, "category": "tea"}, "huge amount"),
            ({"amount": 100, "category": "tea", "member_id": 9999}, "bad member"),
            ({}, "empty body"),
        ]:
            status, payload = anon.request("POST", "/api/expenses", body)
            expect(status == 400 and payload.get("error"), "rejects " + label, status)

        # ---------- members ----------
        status, with_member = anon.request("POST", "/api/members", {"name": "দাদা", "role": "অবসরপ্রাপ্ত"})
        expect(status == 201 and len(with_member["members"]) == 5, "create member", status)
        new_member = [m for m in with_member["members"] if m["name"] == "দাদা"][0]
        status, dup = anon.request("POST", "/api/members", {"name": "দাদা"})
        expect(status == 400, "duplicate member rejected")
        status, _ = anon.request("POST", "/api/members", {"name": " "})
        expect(status == 400, "empty member name rejected")
        status, renamed = anon.request("PATCH", "/api/members/%d" % new_member["id"],
                                       {"name": "দাদু", "role": "অবসরপ্রাপ্ত"})
        expect(status == 200 and any(m["name"] == "দাদু" for m in renamed["members"]), "rename member")
        status, after_delete = anon.request("DELETE", "/api/members/%d" % new_member["id"])
        expect(status == 200 and len(after_delete["members"]) == 4, "delete unused member")
        used_member = state["members"][0]["id"]
        status, guard = anon.request("DELETE", "/api/members/%d" % used_member)
        expect(status == 400, "member with expenses protected", guard.get("error"))

        # ---------- recurring ----------
        status, fresh = anon.request("POST", "/api/recurring",
                                     {"title": "টিউশন", "amount": 800, "category": "education",
                                      "day_of_month": 12, "member_id": member_id})
        expect(status == 201, "create recurring", status)
        made = [r for r in fresh["recurring"] if r["title"] == "টিউশন"][0]
        seeded = [r for r in fresh["recurring"] if r["title"] == "বাড়ি ভাড়া"]
        expect(bool(seeded) and seeded[0]["posted"], "seeded recurring marked as posted")

        status, posted = anon.request("POST", "/api/recurring/%d/post" % made["id"])
        expect(status == 200, "post recurring", status)
        status, again = anon.request("POST", "/api/recurring/%d/post" % made["id"])
        expect(status == 409, "no duplicate recurring post", again.get("error"))
        expect(sum(1 for e in posted["expenses"] if e["note"] == "টিউশন") == 1,
               "recurring created exactly one expense")
        status, _ = anon.request("POST", "/api/recurring",
                                 {"title": "", "amount": 10, "category": "rent", "day_of_month": 5})
        expect(status == 400, "recurring needs a title")
        status, _ = anon.request("POST", "/api/recurring",
                                 {"title": "গ্যাস", "amount": 10, "category": "utilities",
                                  "day_of_month": 40})
        expect(status == 400, "recurring day validated")
        status, _ = anon.request("DELETE", "/api/recurring/%d" % made["id"])
        expect(status == 200, "delete recurring")

        # ---------- reports ----------
        today = state["today"]
        status, report = anon.request("GET", "/api/reports?from=%s-01&to=%s" % (state["month"], today))
        expect(status == 200 and report["total"] >= 0, "reports range", status)
        expect(len(report["by_category"]) > 0, "reports category breakdown")
        expect(len(report["by_member"]) > 0, "reports member breakdown")
        expect(len(report["weekly"]) >= 1, "reports weekly buckets")
        expect(len(report["daily"]) == int(today[8:10]), "reports daily points", len(report["daily"]))
        status, _ = anon.request("GET", "/api/reports?from=%s&to=%s" % (today, state["month"] + "-01"))
        expect(status == 400, "reversed range rejected")

        status, body, headers = anon.raw_get("/api/export.csv?month=" + state["month"])
        expect(status == 200 and headers.get("Content-Type", "").startswith("text/csv"),
               "csv export", headers.get("Content-Type"))
        expect(body.startswith(b"\xef\xbb\xbf"), "csv has utf-8 bom")
        expect("মোট খরচ" in body.decode("utf-8"), "csv has totals row")
        status, _ = Client().request("GET", "/api/export.csv")
        expect(status == 401, "csv requires login")

        # ---------- setup ----------
        budgets = {c["id"]: c["budget"] for c in state["categories"]}
        status, over = anon.request("POST", "/api/setup",
                                    {"month": state["month"], "income": 1000,
                                     "budgets": {"bazar": 5000}, "reserves": []})
        expect(status == 400, "budget above income rejected", over.get("error"))
        status, saved = anon.request("POST", "/api/setup",
                                     {"month": state["month"], "income": 55000, "budgets": budgets,
                                      "reserves": [{"name": "ঈদ ফান্ড", "amount": 3000}]})
        expect(status == 200 and saved["income"] == 55000, "setup saved")
        expect(saved["reserved"] == 3000, "reserve saved")
        expect(saved["safe_today"] == int(max(0, saved["remaining"]) // max(1, saved["days_left"]))
               or saved["remaining"] <= 0, "safe-to-spend formula", saved["safe_today"])

        # ---------- settings ----------
        status, named = anon.request("POST", "/api/settings", {"household": "রহমান পরিবার"})
        expect(status == 200 and named["household"] == "রহমান পরিবার", "household saved")
        status, _ = anon.request("POST", "/api/settings", {"household": ""})
        expect(status == 400, "empty household rejected")

        # ---------- month navigation ----------
        for month in ["2026-01", "2026-06", "2026-12", "2027-02"]:
            status, payload = anon.request("GET", "/api/state?month=" + month)
            expect(status == 200 and payload["month"] == month, "month " + month)
        status, _ = anon.request("GET", "/api/state?month=2026-77")
        expect(status == 400, "invalid month rejected")

        # ---------- password policy & change ----------
        reg = Client()
        status, payload = reg.request("POST", "/api/auth/register",
                                      {"username": "bad user!", "password": "Str0ng@pass"})
        expect(status == 400, "invalid username rejected", payload.get("error"))
        status, payload = reg.request("POST", "/api/auth/register",
                                      {"username": "tester", "password": "short"})
        expect(status == 400, "short password rejected", payload.get("error"))
        status, payload = reg.request("POST", "/api/auth/register",
                                      {"username": "tester", "password": "password"})
        expect(status == 400, "common password rejected", payload.get("error"))
        status, payload = reg.request("POST", "/api/auth/register",
                                      {"username": "tester", "password": "Tester1234"})
        expect(status == 201 and payload["user"]["username"] == "tester", "register works", status)
        tester = Client()
        status, _ = tester.login("tester", "Tester1234")
        expect(status == 200, "new account can log in")

        fam = Client()
        status, _ = fam.login(DEMO_USER, DEMO_PASS)
        expect(status == 200, "second family login works")
        status, payload = fam.request("POST", "/api/auth/password",
                                      {"current": "wrong", "new": "NewDemo123"})
        expect(status == 403, "wrong current password rejected", payload.get("error"))
        status, payload = fam.request("POST", "/api/auth/password",
                                      {"current": DEMO_PASS, "new": "short"})
        expect(status == 400, "weak new password rejected", payload.get("error"))
        status, payload = fam.request("POST", "/api/auth/password",
                                      {"current": DEMO_PASS, "new": "NewDemo123"})
        expect(status == 200, "password changed", payload.get("error"))
        status, _ = tester.request("GET", "/api/state")
        expect(status == 200, "other user's session unaffected")
        status, payload = anon.request("GET", "/api/state")
        expect(status == 401, "other sessions of the same user are revoked", status)
        status, _ = Client().login(DEMO_USER, DEMO_PASS)
        expect(status == 401, "old password no longer works")
        fresh_login = Client()
        status, _ = fresh_login.login(DEMO_USER, "NewDemo123")
        expect(status == 200, "new password works")
        # put the demo password back so the next demo run is painless
        status, _ = fresh_login.request("POST", "/api/auth/password",
                                        {"current": "NewDemo123", "new": DEMO_PASS})
        expect(status == 200, "demo password restored")
        status, _ = anon.login(DEMO_USER, DEMO_PASS)
        expect(status == 200, "original client can log in again")

        # ---------- logout ----------
        temp = Client()
        temp.login(DEMO_USER, DEMO_PASS)
        status, _ = temp.request("POST", "/api/auth/logout")
        expect(status == 200, "logout succeeds")
        status, payload = temp.request("GET", "/api/state")
        expect(status == 401, "session invalid after logout", status)

        # ---------- rate limiting ----------
        expect(clear_attempts(), "login attempts cleared before rate-limit test")
        limiter = Client()
        codes = []
        for _ in range(6):
            status, _ = limiter.login("nobody-here", "WrongPass1")
            codes.append(status)
        expect(codes[:5] == [401] * 5 and codes[5] == 429,
               "login locks after 5 failures", codes)
        expect(clear_attempts(), "login attempts cleared for later tests")

        # ---------- reset ----------
        status, reset = anon.request("POST", "/api/reset-demo")
        expect(status == 200 and len(reset["members"]) == 4, "reset demo", status)
        expect(len(reset["expenses"]) > 20, "reset reseeds history")

        # ---------- persistence across restart ----------
        marker = "পার্সিসটেন্স টেস্ট"
        anon.request("POST", "/api/expenses", {"amount": 111, "category": "bazar", "note": marker})
        proc.terminate()
        proc.wait(timeout=10)
        proc = start_server(env)
        expect(wait_ready(), "server restarts")
        status, after = anon.request("GET", "/api/state")
        expect(status == 200, "session survives restart", status)
        expect(any(e["note"] == marker for e in after["expenses"]), "data persists after restart")
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=10)
        except Exception:
            proc.kill()
        shutil.rmtree(TEST_DATA_DIR, ignore_errors=True)

    say("")
    if problems:
        say("PROBLEMS:", len(problems))
        for item in problems:
            say("  -", item)
        sys.exit(1)
    say("ALL CHECKS PASSED")


if __name__ == "__main__":
    main()
