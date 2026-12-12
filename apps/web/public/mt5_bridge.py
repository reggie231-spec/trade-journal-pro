"""Read-only Trade Journal Pro MT5 bridge. Requires Windows MT5 + Python.
No trading commands, no broker password, no persistent journal token file.
"""
import argparse
import datetime as dt
import getpass
import json
import time
import urllib.request
import urllib.error
from urllib.parse import urlsplit

import MetaTrader5 as mt5


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def snapshot(offset):
    account = mt5.account_info()
    if account is None:
        raise RuntimeError("Log in to the intended account in the desktop MT5 terminal.")
    # Full history. Extend query end to accommodate broker clock offsets.
    deals = mt5.history_deals_get(dt.datetime(1970, 1, 1, tzinfo=dt.timezone.utc),
                                  dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=2))
    if deals is None:
        raise RuntimeError("MT5 history request failed: " + str(mt5.last_error()))
    after = mt5.account_info()
    if after is None or (after.login, after.server) != (account.login, account.server):
        raise RuntimeError("Account changed while reading history; retry.")
    rows, ignored = [], 0
    effects = {0: "in", 1: "out", 2: "in/out", 3: "out by"}
    for deal in deals:
        if deal.type not in (mt5.DEAL_TYPE_BUY, mt5.DEAL_TYPE_SELL):
            ignored += 1
            continue
        if deal.entry not in effects:
            raise RuntimeError("Unsupported MT5 deal entry; no data sent.")
        info = mt5.symbol_info(deal.symbol)
        mode = getattr(info, "trade_calc_mode", None)
        forex = mode in (getattr(mt5, "SYMBOL_CALC_MODE_FOREX", 0),
                         getattr(mt5, "SYMBOL_CALC_MODE_FOREX_NO_LEVERAGE", 5))
        timestamp = dt.datetime.fromtimestamp(deal.time_msc / 1000, dt.timezone.utc) - dt.timedelta(minutes=offset)
        rows.append(dict(ticket=str(deal.ticket), position=str(deal.position_id),
                         symbol=deal.symbol, side="buy" if deal.type == mt5.DEAL_TYPE_BUY else "sell",
                         effect=effects[deal.entry], quantity=deal.volume, price=deal.price,
                         fee=-(deal.commission + deal.swap + deal.fee), profit=deal.profit,
                         timestamp=timestamp.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                         assetClass="forex" if forex else "cfd"))
    return dict(login=str(account.login), server=account.server, currency=account.currency.upper(),
                deals=rows, ignored=ignored)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="Journal HTTPS origin")
    parser.add_argument("--account", required=True, help="Journal connection ID")
    parser.add_argument("--offset-minutes", type=int, required=True,
                        help="Subtract this fixed offset from MT5 deal clock; 0 if already UTC")
    parser.add_argument("--interval", type=int, default=60, help="Seconds between syncs (minimum 60)")
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--terminal", help="Optional path to terminal64.exe")
    args = parser.parse_args()
    url = urlsplit(args.url)
    if url.scheme != "https" or not url.hostname or url.username or url.password or url.query or url.fragment or url.path not in ("", "/"):
        parser.error("Use the HTTPS journal origin only.")
    if not -840 <= args.offset_minutes <= 840 or args.interval < 60:
        parser.error("Invalid offset or interval.")
    token = getpass.getpass("Journal sync token (not MT5 password): ").strip()
    if len(token) != 64 or any(c not in "0123456789abcdef" for c in token):
        parser.error("Invalid journal sync token.")
    if not (mt5.initialize(args.terminal) if args.terminal else mt5.initialize()):
        raise RuntimeError("MT5 initialization failed: " + str(mt5.last_error()))
    opener = urllib.request.build_opener(NoRedirect())
    try:
        while True:
            try:
                body = json.dumps(snapshot(args.offset_minutes), allow_nan=False).encode()
                request = urllib.request.Request(args.url.rstrip("/") + "/api/mt5/sync", data=body,
                    headers={"Content-Type": "application/json", "Authorization": "Bearer " + token,
                             "X-Journal-Account": args.account}, method="POST")
                with opener.open(request, timeout=60) as response:
                    result = json.load(response)
                    print("Synced:", result.get("inserted"), "new deals;", result.get("duplicates"), "duplicates;",
                          result.get("ignoredNonTradeDeals"), "non-trade records ignored", flush=True)
            except urllib.error.HTTPError as error:
                print("Sync rejected:", error.code, error.read(2000).decode(errors="replace"), flush=True)
                if error.code < 500 or args.once:
                    raise SystemExit(1)
            except Exception as error:
                print("Sync failed:", error, flush=True)
                if args.once:
                    raise SystemExit(1)
            if args.once:
                break
            time.sleep(args.interval)
    finally:
        mt5.shutdown()


if __name__ == "__main__":
    main()
