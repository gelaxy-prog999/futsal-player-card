import json, re, sys, traceback
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8787"
out = "/tmp/uicheck"
errors, notes, shots = [], [], []
def watch(page, tag):
    page.on("console", lambda m: m.type == "error" and errors.append(f"{tag}: {m.text[:200]}"))
    page.on("pageerror", lambda e: errors.append(f"{tag} uncaught: {str(e)[:300]}"))
with sync_playwright() as pw:
    b = pw.chromium.launch()
    def ctx():
        c = b.new_context(viewport={"width": 390, "height": 1600}, device_scale_factor=1)
        return c
    try:
        A = ctx(); pa = A.new_page(); watch(pa, "A")
        def shot(p, n):
            path = f"{out}/{n}.png"; p.screenshot(path=path, full_page=False); shots.append(path)
        pa.goto(BASE + "/setup.html")
        pa.fill("#roster", "\n".join(["관리자A*", "관리자B*"] + [f"선수{i:02d}" for i in range(1, 19)]))
        pa.get_by_role("button", name="명단 등록하고 링크 만들기").click()
        pa.wait_for_selector("#result:not([hidden])")
        txt = pa.locator("#all").input_value()
        links = {}
        for block in txt.split("\n\n"):
            name, link = block.split("\n")
            links[name.replace(" (관리자)", "")] = link
        notes.append(f"links={len(links)}")
        shot(pa, "0-setup")
        # 관리자A로 로그인
        pa.goto(links["관리자A"]); pa.wait_for_selector(".pcard")
        notes.append("url after login: " + pa.url)
        shot(pa, "1-mycard-empty")
        # 레귤러 12명 표시 (API로)
        regs = list(links)[:12]
        pa.evaluate("""async (names) => {
          const r = await fetch('/api/admin/members'); const { members } = await r.json();
          for (const m of members) if (names.includes(m.name)) await fetch('/api/members/' + m.id, { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ regular: true, position: '수비' }) });
        }""", regs)
        # 팀원 관리 UI로 HTML 이름 추가
        pa.get_by_role("tab", name="팀원").click(); pa.wait_for_selector(".member")
        pa.get_by_role("button", name="팀원 관리 (추가·수정·링크 발급)").click(); pa.wait_for_selector("#new-name")
        pa.fill("#new-name", "<b>x</b>"); pa.get_by_role("button", name="추가", exact=True).click()
        pa.wait_for_selector(".linkbox"); shot(pa, "2-manage")
        pa.get_by_role("button", name="← 팀원 목록").click(); pa.wait_for_selector(".member")
        notes.append("html-name-as-text: " + str(pa.locator(".member .nm", has_text="<b>x</b>").count() == 1 and pa.locator(".member .nm b").count() == 0))
        shot(pa, "3-team")
        # 매치업
        pa.get_by_role("tab", name="매치업").click(); pa.wait_for_selector("#guest-name")
        # 레귤러 12명 중 1명 빼서 11명 → 깍두기 정하기
        pa.locator(".att input[type=checkbox]").nth(11).uncheck(); pa.wait_for_timeout(400)
        notes.append("uneven recommend disabled: " + str(pa.get_by_role("button", name="팀 추천", exact=True).is_disabled()))
        pa.get_by_role("button", name="깍두기 정하기").click(); pa.wait_for_selector("#joker-pick")
        pa.select_option("#joker-pick", index=11); pa.wait_for_timeout(500)
        pa.get_by_role("button", name="팀 추천", exact=True).click(); pa.wait_for_selector(".cand")
        notes.append("cand sizes: " + ",".join(pa.locator(".cand").first.locator(".team h3").all_inner_texts()))
        shot(pa, "4-cands")
        pa.get_by_role("button", name="이 조합으로 확정").first.click(); pa.wait_for_selector(".numrow")
        shot(pa, "5-confirmed")
        # 번호 중복
        sels = pa.locator(".numrow select")
        sels.nth(0).select_option("2"); pa.wait_for_timeout(600)
        notes.append("swap flash: " + (pa.locator(".flash").inner_text() if pa.locator(".flash").count() else "none"))
        notes.append("first two numbers after swap: " + ",".join(pa.locator(".numrow .num").all_inner_texts()[:2]))
        pa.get_by_role("button", name="경기 취소 (비·휴일 등)").click(); pa.wait_for_timeout(300)
        notes.append("cancel asks confirm: " + str(pa.get_by_role("button", name="정말 취소하기 (되돌릴 수 없어요)").count() == 1))
        pa.get_by_role("button", name="그만두기").click(); pa.wait_for_timeout(300)
        # 평가 기간 열기
        date = pa.evaluate("async () => (await (await fetch('/api/rating')).json()).matchup.date")
        pa.evaluate("async (iso) => fetch('/dev/now', {method:'POST', body: JSON.stringify({iso})})", f"{date}T13:30:00Z")
        teams = pa.evaluate("async () => (await (await fetch('/api/rating')).json()).matchup.teams")
        members_in = [p["name"] for t in teams for p in t["players"] if not p["guest"]]
        rater = [n for n in members_in if n != "관리자A"][0]
        notes.append(f"rater={rater} date={date}")
        B = ctx(); pb = B.new_page(); watch(pb, "B")
        pb.goto(links[rater]); pb.wait_for_selector(".evalp")
        notes.append("B landed on eval tab: " + str(pb.get_by_role("tab", name=re.compile("평가하기")).get_attribute("aria-selected")))
        pb.locator(".evalp").nth(0).locator(".chip").nth(0).click(); pb.wait_for_timeout(300)
        pb.locator(".evalp").nth(0).locator(".chip").nth(1).click(); pb.wait_for_timeout(300)
        pb.locator(".evalp").nth(0).locator(".chip").nth(7).click(); pb.wait_for_timeout(300)
        pb.locator(".evalp").nth(0).locator(".chip").nth(8).click(); pb.wait_for_timeout(300)
        e0 = pb.locator(".evalp").nth(0)
        notes.append("role single: finisher=" + e0.locator(".chip").nth(0).get_attribute("aria-pressed") + " pivo=" + e0.locator(".chip").nth(1).get_attribute("aria-pressed")
                     + "; 3rd skill disabled=" + str(e0.locator(".chip").nth(5).is_disabled()))
        pb.locator(".evalp").nth(1).locator(".chip").nth(1).click(); pb.wait_for_timeout(300)
        shot(pb, "6-eval")
        target = pb.locator(".evalp").nth(0).locator(".hd b").inner_text()
        pb.get_by_role("button", name=re.compile("평가 보내기")).click(); pb.wait_for_selector("text=명을 평가했어요")
        shot(pb, "7-eval-sent")
        # 관리자가 대상 카드 확인
        pa.get_by_role("tab", name="팀원").click(); pa.wait_for_selector(".member")
        pa.locator(".member", has_text=target).first.click(); pa.wait_for_selector(".pcard")
        notes.append("target card style: " + pa.locator(".style-line").inner_text().replace("\n", " / "))
        shot(pa, "8-target-card")
        # 대상 본인 카드의 이번 주 팀 배너
        C = ctx(); pc = C.new_page(); watch(pc, "C")
        pc.goto(links[target]); pc.wait_for_selector(".evalp"); pc.get_by_role("tab", name="내 카드").click(); pc.wait_for_selector(".pcard"); shot(pc, "9-banner")
        notes.append("banner: " + (pc.locator(".myteam").inner_text().replace("\n", " ") if pc.locator(".myteam").count() else "none"))
        # 대상 팀원(플레이어)의 매치업 탭: 보기 전용
        pc.get_by_role("tab", name="매치업").click(); pc.wait_for_selector(".teams")
        notes.append("player match view: edit buttons=" + str(pc.get_by_role("button", name=re.compile("추천|확정|취소")).count()) + ", axes=" + str(pc.locator(".axes").count()))
        shot(pc, "11-player-match")
        # 인트로: 플레이어 + 4자리 → 처음이면 이름 고르기
        D = ctx(); pd = D.new_page(); watch(pd, "D")
        pd.goto(BASE + "/"); pd.wait_for_selector("text=어떻게 들어오세요?")
        shot(pd, "10-intro")
        pd.get_by_role("button", name=re.compile("^플레이어")).click(); pd.fill("#pin", "4821")
        pd.get_by_role("button", name="들어가기").click(); pd.wait_for_selector("text=처음이시네요")
        shot(pd, "10b-pick-name")
        pd.get_by_role("button", name="선수10", exact=True).click(); pd.wait_for_selector("text=선수10님 맞아요?")
        shot(pd, "10c-confirm")
        pd.get_by_role("button", name="다시 고를게요").click(); pd.wait_for_selector("text=처음이시네요")
        pd.get_by_role("button", name="선수10", exact=True).click(); pd.get_by_role("button", name="네, 맞아요").click(); pd.wait_for_selector("#who .pill")
        notes.append("first register header: " + pd.locator("#who").inner_text().replace("\n", " "))
        E = ctx(); pe = E.new_page(); watch(pe, "E")
        pe.goto(BASE + "/"); pe.wait_for_selector("text=어떻게 들어오세요?")
        pe.get_by_role("button", name=re.compile("^매니저")).click(); pe.fill("#pin", "4821")
        pe.get_by_role("button", name="들어가기").click(); pe.wait_for_timeout(800)
        notes.append("player pin as manager: " + pe.locator("[role=status]").last.inner_text())
        pe.get_by_role("button", name=re.compile("^플레이어")).click(); pe.get_by_role("button", name="들어가기").click(); pe.wait_for_selector("#who .pill")
        notes.append("second login 4 digits only: " + pe.locator("#who").inner_text().replace("\n", " "))
        pe.get_by_role("button", name="나가기").click(); pe.wait_for_selector("text=어떻게 들어오세요?")
        notes.append("logout back to intro ok")
        # 매니저: 번호 초기화 확인
        pa.get_by_role("tab", name="팀원").click(); pa.get_by_role("button", name=re.compile("팀원 관리")).click(); pa.wait_for_selector("text=번호 등록됨")
        pa.get_by_role("button", name="번호 초기화").first.click(); pa.wait_for_selector("text=이번 주 평가도 지우기")
        shot(pa, "12-reset-ask")
        pa.get_by_role("button", name="이번 주 평가도 지우기").click(); pa.wait_for_selector("text=평가 0건을 지웠어요")
        notes.append("reset: " + pa.locator(".flash").first.inner_text())
    except Exception:
        notes.append("FAILED " + traceback.format_exc()[-1200:])
    b.close()
print(json.dumps({"notes": notes, "errors": errors, "shots": shots}, ensure_ascii=False, indent=1))
