"""Read-only capability check; never expose credentials or account/rule data."""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def request(path):
    req = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/" + path,
        headers={"Authorization": "Bearer " + os.environ["CLOUDFLARE_API_TOKEN"]},
    )
    try:
        response = urllib.request.urlopen(req, timeout=30)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        data = json.load(response)
        return response.status, data


def summary(status, data):
    return {
        "httpStatus": status,
        "success": data.get("success") is True,
        "errorCodes": [item.get("code") for item in data.get("errors", [])],
    }


def main():
    if not os.environ.get("CLOUDFLARE_API_TOKEN"):
        print(json.dumps({"tokenConfigured": False}))
        return 1
    zone_name = "gemigo.app"
    status, data = request("zones?name=" + urllib.parse.quote(zone_name))
    output = {"zoneLookup": summary(status, data)}
    if not data.get("success"):
        print(json.dumps(output))
        return 1
    zones = [zone for zone in data["result"] if zone["name"] == zone_name]
    expected_account = os.environ.get("CLOUDFLARE_ACCOUNT_ID")
    if len(zones) != 1 or not expected_account or zones[0]["account"]["id"] != expected_account:
        print(json.dumps({**output, "expectedZoneAccountMatched": False}))
        return 1
    status, data = request("zones/" + zones[0]["id"] + "/rulesets")
    output["edgeRulesetsRead"] = summary(status, data)
    if data.get("success"):
        output["customFirewallRulesetPresent"] = any(
            row.get("phase") == "http_request_firewall_custom" for row in data["result"]
        )
    print(json.dumps(output))
    return 0 if data.get("success") else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        # HTTP payloads and exception text can contain operational identifiers.
        print(json.dumps({"failed": True, "errorType": type(error).__name__}))
        sys.exit(1)
