/** @jsxRuntime automatic */
/** @jsxImportSource maniatsx */
import { Script, ms, type Vec2 } from "maniatsx";
import { FLAG_ALPHABET, FLAG_HEX } from "./country-flag-decode";

export interface CountryFlagProps {
  pos?: Vec2;
  size: Vec2;
  // Initial login; later changes go through the quad's `login` data attribute
  login?: string;
  id?: string;
  "z-index"?: number;
}

const WORLD = "file://Media/Flags/WOR.dds";

// Plain ManiaScript (no client compiler), so the GBX service can render the kit untransformed.
// Per quad: data-login (input), data-flaglogin (last resolved login), data-flagurl (applied URL)
// and data-flagstate ("wait" while a zone lookup or a player join could still change the flag).
const GLOBALS = ms`
declare Integer[Text] TmcpFlag_Alpha;
declare Text[Text] TmcpFlag_Urls;
declare Text[] TmcpFlag_Queue;
declare Text[] TmcpFlag_Batch;
declare Text TmcpFlag_Task;
declare Integer TmcpFlag_Last;
declare Integer TmcpFlag_Recheck;
declare Integer TmcpFlag_RetryAt;
`;

const FUNCTIONS = ms`
// Login (22-char base64url) -> lowercase dashed account UUID, "" when it isn't one
Text TmcpFlag_Decode(Text _Login) {
  if (TL::Length(_Login) != 22) return "";
  declare Integer[] Weights = [32, 16, 8, 4, 2, 1];
  declare Integer[] Bits;
  for (I, 0, 21) {
    declare Text Letter = TL::SubText(_Login, I, 1);
    if (!TmcpFlag_Alpha.existskey(Letter)) return "";
    declare Integer Value = TmcpFlag_Alpha[Letter];
    foreach (Weight in Weights) {
      if (Value >= Weight) {
        Bits.add(1);
        Value -= Weight;
      } else {
        Bits.add(0);
      }
    }
  }
  declare Text Hex = ${FLAG_HEX};
  declare Text Out = "";
  for (N, 0, 31) {
    if (N == 8 || N == 12 || N == 16 || N == 20) Out ^= "-";
    declare Integer Nibble = Bits[N * 4] * 8 + Bits[N * 4 + 1] * 4 + Bits[N * 4 + 2] * 2 + Bits[N * 4 + 3];
    Out ^= TL::SubText(Hex, Nibble, 1);
  }
  return Out;
}

// The user's own flag, for players connected to the server; "" when unknown
Text TmcpFlag_PlayerUrl(Text _Login) {
  foreach (Player in Players) {
    declare CUser Owner <=> Player.User;
    if (Owner != Null) {
      if (Owner.Login == _Login) return Owner.CountryFlagUrl;
    }
  }
  return "";
}

Void TmcpFlag_Enqueue(Text _Account) {
  if (TmcpFlag_Queue.exists(_Account)) return;
  if (TmcpFlag_Batch.exists(_Account)) return;
  TmcpFlag_Queue.add(_Account);
}

Void TmcpFlag_Apply(CMlQuad _Quad, Text _Login, Text _Url, Boolean _Wait) {
  if (_Quad.DataAttributeGet("flagurl") != _Url) {
    _Quad.ChangeImageUrl(_Url);
    _Quad.DataAttributeSet("flagurl", _Url);
  }
  _Quad.DataAttributeSet("flaglogin", _Login);
  if (_Wait) _Quad.DataAttributeSet("flagstate", "wait");
  else _Quad.DataAttributeSet("flagstate", "done");
}

Void TmcpFlag_Resolve(CMlQuad _Quad) {
  declare Text World = ${WORLD};
  declare Text Login = _Quad.DataAttributeGet("login");
  // Fake players (*...) and placeholders have no zone
  if (TL::Length(Login) != 22 || TL::StartsWith("*", Login)) {
    TmcpFlag_Apply(_Quad, Login, World, False);
    return;
  }
  declare Text Url = TmcpFlag_PlayerUrl(Login);
  if (Url != "") {
    TmcpFlag_Apply(_Quad, Login, Url, False);
    return;
  }
  declare Text Account = TmcpFlag_Decode(Login);
  if (Account == "") {
    TmcpFlag_Apply(_Quad, Login, World, False);
    return;
  }
  if (TmcpFlag_Urls.existskey(Account)) {
    Url = TmcpFlag_Urls[Account];
    // A cached miss stays World, but a player joining later can still fix it
    TmcpFlag_Apply(_Quad, Login, Url, Url == World);
    return;
  }
  // ZoneFlags/Login only knows connected players; show it until the zone task answers
  TmcpFlag_Apply(_Quad, Login, "file://ZoneFlags/Login/" ^ Login ^ "/country", True);
  TmcpFlag_Enqueue(Account);
}

// Resolves quads whose login changed; with _Waiting also those that may still improve
Void TmcpFlag_Sweep(Boolean _Waiting) {
  Page.GetClassChildren("tmcp-flag", Page.MainFrame, True);
  foreach (Control in Page.GetClassChildren_Result) {
    declare CMlQuad Quad <=> (Control as CMlQuad);
    if (Quad != Null) {
      if (Quad.DataAttributeGet("flaglogin") != Quad.DataAttributeGet("login")) {
        TmcpFlag_Resolve(Quad);
      } else if (_Waiting && Quad.DataAttributeGet("flagstate") == "wait") {
        TmcpFlag_Resolve(Quad);
      }
    }
  }
}

// One zone task in flight, carrying every queued account
Void TmcpFlag_Start() {
  if (TmcpFlag_Task != "" || TmcpFlag_Queue.count == 0) return;
  if (Now < TmcpFlag_RetryAt) return;
  declare CRankingsZoneMgr Zones <=> ZoneMgr;
  declare CUserV2Manager Users <=> UserMgr;
  if (Zones == Null || Users == Null) return;
  declare CUserV2Profile Profile <=> Users.MainUserProfile;
  if (Profile == Null) return;
  declare Text[] Batch = TmcpFlag_Queue;
  declare CTaskResult_UserZoneList Task <=> Zones.RetrieveUserZoneList(Profile.Id, Batch);
  if (Task == Null) return;
  TmcpFlag_Queue.clear();
  TmcpFlag_Batch = Batch;
  TmcpFlag_Task = "" ^ Task.Id;
}

// Collects a finished task into the cache, releases it and applies the result
Void TmcpFlag_Poll() {
  if (TmcpFlag_Task == "") return;
  declare CRankingsZoneMgr Zones <=> ZoneMgr;
  declare Boolean Found = False;
  declare Boolean Finished = False;
  declare Boolean Succeeded = False;
  declare Ident FinishedId = NullId;
  if (Zones != Null) {
    foreach (Result in Zones.TaskResults) {
      if (Result != Null && ("" ^ Result.Id) == TmcpFlag_Task) {
        Found = True;
        if (!Result.IsProcessing) {
          Finished = True;
          FinishedId = Result.Id;
          if (Result.HasSucceeded) {
            declare CTaskResult_UserZoneList Task <=> (Result as CTaskResult_UserZoneList);
            if (Task != Null) {
              Succeeded = True;
              foreach (Account in TmcpFlag_Batch) {
                declare CZone Zone <=> Task.GetUserZone(Account);
                declare Text Url = "";
                if (Zone != Null) {
                  Url = Zone.CountryFlagUrl;
                  if (Url == "") Url = Zone.FlagUrl;
                }
                // Cache misses as World, so they aren't requested again
                if (Url == "") Url = ${WORLD};
                TmcpFlag_Urls[Account] = Url;
              }
            }
          }
        }
        break;
      }
    }
  }
  if (!Found || Finished) {
    TmcpFlag_Batch.clear();
    TmcpFlag_Task = "";
    // Failed or vanished tasks retry later instead of every tick
    if (!Succeeded) TmcpFlag_RetryAt = Now + 5000;
  }
  // Release outside the loop, which walks the manager's task list
  if (Finished && Zones != Null) Zones.TaskResult_Release(FinishedId);
  if (Succeeded) TmcpFlag_Sweep(True);
}

Void TmcpFlag_Tick() {
  // Waiting flags also re-check the connected players, since a player can join after a zone miss
  declare Boolean Recheck = Now - TmcpFlag_Recheck >= 1000;
  if (Recheck) TmcpFlag_Recheck = Now;
  TmcpFlag_Sweep(Recheck);
  TmcpFlag_Poll();
  TmcpFlag_Start();
}
`;

const MAIN = ms`
for (I, 0, 63) {
  TmcpFlag_Alpha[TL::SubText(${FLAG_ALPHABET}, I, 1)] = I;
}
`;

const LOOP = ms`
if (Now - TmcpFlag_Last >= 250) {
  TmcpFlag_Last = Now;
  TmcpFlag_Tick();
}
`;

// A country flag that follows its quad's `login` data attribute. Needs SDK 7.
export function CountryFlag(props: CountryFlagProps) {
  return (
    <>
      <Script.Include lib="TextLib" as="TL" />
      <Script.Globals id="tmcp-flag">{GLOBALS}</Script.Globals>
      <Script.Functions id="tmcp-flag">{FUNCTIONS}</Script.Functions>
      <Script.Main id="tmcp-flag">{MAIN}</Script.Main>
      <Script.Loop id="tmcp-flag">{LOOP}</Script.Loop>
      <quad
        id={props.id}
        class="tmcp-flag"
        data-login={props.login ?? ""}
        pos={props.pos}
        size={props.size}
        z-index={props["z-index"]}
        image={WORLD}
      />
    </>
  );
}
