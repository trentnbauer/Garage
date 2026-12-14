// Demo only: a real-world brake-fade diagnosis, with the names, links and places taken out. store.ts pulls it in
// behind DEMO (not seed.ts, which plain Node tests import), so it never reaches the production build. Photos live in web/demo-public (also demo only).
import { type Garage, type Part, type Task, today } from './model.ts';

/** Dates below were written on this day; the seed moves them so the job always looks recent. */
export const BRAKES_WRITTEN = '2026-12-14';

export const BRAKES_TASK = {
  "id": "glk23j0",
  "title": "Brakes Fading",
  "type": "Brakes",
  "priority": "High",
  "est": 365.82,
  "labour": 0,
  "note": "Brakes fade during short drives when very hot. Appears to only happen when driving at highway speeds 80km+\n\nRear passenger caliper too hot to touch - others are fine.",
  "drive": "Around the block",
  "assignee": "u1",
  "due": "",
  "photos": [],
  "files": [
    {
      "id": "21e392a1f294d0b56cecca64",
      "name": "Order confirmation 1.txt",
      "type": "text/plain",
      "size": 73,
      "src": "./demo/brakes/21e392a1f294d0b56cecca64.txt",
      "at": "2026-08-27T12:00:00.000Z"
    },
    {
      "id": "37f46e9d68aaf225996ec1c3",
      "name": "Invoice.txt",
      "type": "text/plain",
      "size": 65,
      "src": "./demo/brakes/37f46e9d68aaf225996ec1c3.txt",
      "at": "2026-08-27T12:00:00.000Z"
    },
    {
      "id": "fc20216b1580be0994f01e5f",
      "name": "Order confirmation 3.txt",
      "type": "text/plain",
      "size": 73,
      "at": "2026-12-11T05:05:52.627Z",
      "src": "./demo/brakes/fc20216b1580be0994f01e5f.txt"
    }
  ],
  "activity": [
    {
      "id": "nwg4ki0",
      "at": "2026-08-27T09:00:00.000Z",
      "kind": "event",
      "text": "Imported from maintenance plan"
    },
    {
      "id": "9hepkir",
      "at": "2026-11-29T12:33:00.299Z",
      "kind": "note",
      "text": "I have been driving around town, maxing out at 60kmph and not had any issues with brakes.\nI did have issues after sitting on the highway for 15 minutes at 100km and maybe an additional 10 minutes at 80km"
    },
    {
      "id": "2gt39pg",
      "at": "2026-11-29T12:39:50.143Z",
      "kind": "event",
      "text": "Marked “Penrite Super DOT 4” as installed"
    },
    {
      "id": "p1u2wj1",
      "at": "2026-11-29T12:40:04.816Z",
      "kind": "event",
      "text": "Added part “Rear Brake Rebuild kit” to the parts list"
    },
    {
      "id": "e459p9v",
      "at": "2026-11-29T12:40:13.669Z",
      "kind": "event",
      "text": "Edited part “Rear Brake Rebuild kit”"
    },
    {
      "id": "l96v28k",
      "at": "2026-11-29T12:40:18.671Z",
      "kind": "event",
      "text": "Edited part “Rear Brake Rebuild kit”"
    },
    {
      "id": "coz4038",
      "at": "2026-11-29T12:40:27.745Z",
      "kind": "event",
      "text": "Edited estimate"
    },
    {
      "id": "qlrt20i",
      "at": "2026-11-29T12:40:38.120Z",
      "kind": "event",
      "text": "Edited driving limit"
    },
    {
      "id": "bck2cwu",
      "at": "2026-11-29T12:40:53.843Z",
      "kind": "event",
      "text": "Edited assignee"
    },
    {
      "id": "cm8ea0t",
      "at": "2026-11-29T23:59:58.872Z",
      "kind": "note",
      "text": "Jacked up the rear, put in neutral and hand break off. Span both rear wheels - rear passenger was a bit tighter but span. Pumped breaks 30 times and tried again. Rear drivers side the same, unable to turn passenger side. Opened the bleed valve on caliper and it dribbled out - not under pressure. Likely a caliper issue.\nReplaced brake fluid and still doing it."
    },
    {
      "id": "2v1vtrv",
      "at": "2026-11-30T00:00:03.767Z",
      "kind": "note",
      "text": "Rear passenger caliper too hot to touch - others are fine."
    },
    {
      "id": "5zyn16f",
      "at": "2026-11-30T00:01:29.207Z",
      "kind": "event",
      "text": "Edited estimate"
    },
    {
      "id": "i4lmk7t",
      "at": "2026-11-30T03:34:00.333Z",
      "kind": "event",
      "text": "Edited description"
    },
    {
      "id": "lbal12l",
      "at": "2026-12-03T03:40:51.907Z",
      "kind": "note",
      "text": "Went to a local wrecker to try and find a caliper - no luck"
    },
    {
      "id": "u6fhhdc",
      "at": "2026-12-03T03:40:53.592Z",
      "kind": "event",
      "text": "Edited type"
    },
    {
      "id": "njy98ys",
      "at": "2026-12-03T03:41:34.638Z",
      "kind": "event",
      "text": "Marked “Rear Brake Rebuild kit” as in stock"
    },
    {
      "id": "2qu6cfv",
      "at": "2026-12-03T22:20:08.783Z",
      "kind": "note",
      "text": "Bled brakes",
      "dtype": "repair"
    },
    {
      "id": "8cvszf0",
      "at": "2026-12-07T05:22:01.412Z",
      "kind": "event",
      "text": "Edited type"
    },
    {
      "id": "w6yqm9q",
      "at": "2026-12-08T09:56:53.943Z",
      "kind": "note",
      "text": "Pads from good side",
      "photos": [
        {
          "id": "ed8c820fad035a49a79de4ed",
          "src": "./demo/brakes/ed8c820fad035a49a79de4ed.jpg"
        },
        {
          "id": "b1886d55200a0b9a07164f75",
          "src": "./demo/brakes/b1886d55200a0b9a07164f75.jpg"
        }
      ],
      "dtype": "result"
    },
    {
      "id": "ogevsbg",
      "at": "2026-12-08T09:57:05.355Z",
      "kind": "note",
      "text": "Pads from bad side",
      "photos": [
        {
          "id": "01c7bc04a64d435f6672082e",
          "src": "./demo/brakes/01c7bc04a64d435f6672082e.jpg"
        },
        {
          "id": "bb951f972004ee9ca0313d62",
          "src": "./demo/brakes/bb951f972004ee9ca0313d62.jpg"
        },
        {
          "id": "3222f2ad6ff6ec937081d282",
          "src": "./demo/brakes/3222f2ad6ff6ec937081d282.jpg"
        }
      ],
      "dtype": "result"
    },
    {
      "id": "tl49hod",
      "at": "2026-12-08T10:07:53.032Z",
      "kind": "note",
      "text": "Good side brake shoes and caliper pistol",
      "photos": [
        {
          "id": "105bf7e642d63f6527e55be3",
          "src": "./demo/brakes/105bf7e642d63f6527e55be3.jpg"
        },
        {
          "id": "92c33c89f4cd1d5367b76911",
          "src": "./demo/brakes/92c33c89f4cd1d5367b76911.jpg"
        },
        {
          "id": "4687099bb39059ce0f3014c5",
          "src": "./demo/brakes/4687099bb39059ce0f3014c5.jpg"
        },
        {
          "id": "5dc947c1a3f0f6e942633c87",
          "src": "./demo/brakes/5dc947c1a3f0f6e942633c87.jpg"
        },
        {
          "id": "fb5797d515e03c7a24a082da",
          "src": "./demo/brakes/fb5797d515e03c7a24a082da.jpg"
        }
      ],
      "dtype": "result"
    },
    {
      "id": "g11ammo",
      "at": "2026-12-08T10:24:39.014Z",
      "kind": "note",
      "text": "Bad side caliper",
      "photos": [
        {
          "id": "1e618688c939abe7ba5bcbef",
          "src": "./demo/brakes/1e618688c939abe7ba5bcbef.jpg"
        },
        {
          "id": "0b5b7ac863806a46d0a9331e",
          "src": "./demo/brakes/0b5b7ac863806a46d0a9331e.jpg"
        },
        {
          "id": "a477cec9d64bc4e9fb39b4bd",
          "src": "./demo/brakes/a477cec9d64bc4e9fb39b4bd.jpg"
        },
        {
          "id": "59c3d690ae56b421cf05dff3",
          "src": "./demo/brakes/59c3d690ae56b421cf05dff3.jpg"
        }
      ],
      "dtype": "observation"
    },
    {
      "id": "i3yvkif",
      "at": "2026-12-08T10:26:49.693Z",
      "kind": "note",
      "text": "Bad side brake shoes",
      "photos": [
        {
          "id": "d21c9d7a8fe29851b89596d1",
          "src": "./demo/brakes/d21c9d7a8fe29851b89596d1.jpg"
        },
        {
          "id": "8b32ed170204eb50ed0b5ac1",
          "src": "./demo/brakes/8b32ed170204eb50ed0b5ac1.jpg"
        },
        {
          "id": "bdea480cf82f09d5f11b29a5",
          "src": "./demo/brakes/bdea480cf82f09d5f11b29a5.jpg"
        },
        {
          "id": "eb8124a3d0d1dd4cef0277c4",
          "src": "./demo/brakes/eb8124a3d0d1dd4cef0277c4.jpg"
        },
        {
          "id": "4724507538453995ee213bef",
          "src": "./demo/brakes/4724507538453995ee213bef.jpg"
        }
      ],
      "dtype": "observation"
    },
    {
      "id": "aekuz0k",
      "at": "2026-12-08T11:17:14.775Z",
      "kind": "note",
      "text": "Need to buy something to plug the hard line for when I remove the calipers"
    },
    {
      "id": "v5o08u4",
      "at": "2026-12-08T11:17:41.001Z",
      "kind": "note",
      "text": "New rotors installed on both sides",
      "photos": [
        {
          "id": "96410af1b884b058be159288",
          "src": "./demo/brakes/96410af1b884b058be159288.jpg"
        }
      ],
      "dtype": "repair"
    },
    {
      "id": "3ijigfe",
      "at": "2026-12-10T09:39:20.978Z",
      "kind": "note",
      "text": "Attempted to get pistons out with compressed air, seized in."
    },
    {
      "id": "vi87zgz",
      "at": "2026-12-10T10:17:23.048Z",
      "kind": "note",
      "text": "It appears the cut out in the piston has 1 part pointing towards the inside of the caliper, and the other away from the bleed valve",
      "photos": [
        {
          "id": "8857b91b6466cb35d1d508ae",
          "src": "./demo/brakes/8857b91b6466cb35d1d508ae.jpg"
        },
        {
          "id": "25f4219290aa17141d4522b5",
          "src": "./demo/brakes/25f4219290aa17141d4522b5.jpg"
        }
      ],
      "dtype": "observation"
    },
    {
      "id": "6hb1b4m",
      "at": "2026-12-10T11:38:14.597Z",
      "kind": "note",
      "text": "Possible alternative - remanufactured calipers from US\nhttps://example.com/link\n\nhttps://example.com/link"
    },
    {
      "id": "c2k1fzr",
      "at": "2026-12-11T03:06:48.335Z",
      "kind": "note",
      "text": "Local brake shops unable to remove pistons locally"
    },
    {
      "id": "gg7qurl",
      "at": "2026-12-11T05:04:38.895Z",
      "kind": "note",
      "text": "I've ordered the remanufactured calipers pre below"
    },
    {
      "id": "wpok3vg",
      "at": "2026-12-11T05:06:52.530Z",
      "kind": "event",
      "text": "Imported 3 receipt items"
    },
    {
      "id": "1ju4jco",
      "at": "2026-12-11T05:07:08.803Z",
      "kind": "event",
      "text": "Edited estimate"
    },
    {
      "id": "oo3jkm7",
      "at": "2026-12-11T05:42:26.785Z",
      "kind": "event",
      "text": "Added part “Penrite Super DOT 4” to the parts list"
    },
    {
      "id": "5oll00q",
      "at": "2026-12-11T05:42:31.755Z",
      "kind": "event",
      "text": "Edited part “Penrite Super DOT 4”"
    },
    {
      "id": "a3z3l2a",
      "at": "2026-12-11T05:43:37.760Z",
      "kind": "event",
      "text": "Edited estimate"
    },
    {
      "id": "k7q1wyc",
      "at": "2026-12-12T09:39:05.555Z",
      "kind": "note",
      "text": "Caliper shipping https://example.com/link",
      "pinned": true
    },
    {
      "id": "72glhub",
      "at": "2026-12-12T22:49:10.369Z",
      "kind": "event",
      "text": "Edited part “NUGEON9702710B (97-02710B) Caliper (8708.30.9323)”"
    },
    {
      "id": "3g6i5er",
      "at": "2026-12-12T22:49:19.559Z",
      "kind": "event",
      "text": "Edited part “NUGEON9702710A (97-02710A) Caliper (8708.30.9323)”"
    },
    {
      "id": "7oycqov",
      "at": "2026-12-14T06:25:57.372Z",
      "kind": "event",
      "text": "Edited part “Caliper”"
    },
    {
      "id": "6932a49",
      "at": "2026-12-14T06:26:04.195Z",
      "kind": "event",
      "text": "Edited part “Caliper”"
    },
    {
      "id": "jbptllz",
      "at": "2026-12-14T06:26:15.461Z",
      "kind": "event",
      "text": "Edited part “Caliper Shipping”"
    },
    {
      "id": "y1ak7x0",
      "at": "2026-12-14T06:26:24.570Z",
      "kind": "event",
      "text": "Edited part “Brake Fluid”"
    },
    {
      "id": "nltraq1",
      "at": "2026-12-14T06:26:40.228Z",
      "kind": "event",
      "text": "Edited part “Brake Fluid”"
    },
    {
      "id": "3e0utw0",
      "at": "2026-12-14T06:26:58.690Z",
      "kind": "event",
      "text": "Edited part “Rear Caliper Rebuild kit”"
    },
    {
      "id": "ys64lk1",
      "at": "2026-12-14T06:27:20.872Z",
      "kind": "event",
      "text": "Edited estimate"
    }
  ],
  "createdBy": null,
  "createdAt": "2026-08-27T09:00:00.000Z",
  "fault": {
    "symptoms": "Brakes fading after highway driving",
    "conditions": [
      "Braking"
    ],
    "suspect": "Bad rear passenger caliper",
    "freq": "often"
  },
  "lane": "repairs",
  "checklist": [
    {
      "id": "3jepssd",
      "label": "Replace rear rotors",
      "result": "pass"
    },
    {
      "id": "ebi2scg",
      "label": "Replace rear brake pads",
      "result": null
    },
    {
      "id": "cp4ow3w",
      "label": "Rebuild rear calipers",
      "result": null
    },
    {
      "id": "59n8ik6",
      "label": "Replace rear hoses",
      "result": null
    }
  ]
} as unknown as Task;

export const BRAKES_PARTS = [
  {
    "id": "npdb01e",
    "vid": "v2",
    "cardId": "glk23j0",
    "recId": null,
    "name": "Rear brake hose",
    "partNo": "1264280335",
    "vendor": "",
    "qty": 2,
    "cost": 28,
    "status": "In stock",
    "url": "",
    "at": "2026-08-27T12:00:00.000Z"
  },
  {
    "id": "upbo9lh",
    "vid": "v2",
    "cardId": "glk23j0",
    "recId": null,
    "name": "Brake Fluid",
    "partNo": "Penrite Super DOT 4",
    "vendor": "",
    "qty": 2,
    "cost": 21,
    "status": "Installed",
    "url": "",
    "at": "2026-08-27T12:00:00.000Z"
  },
  {
    "id": "wym7bti",
    "vid": "v2",
    "cardId": "glk23j0",
    "partNo": "NUGEON9702710B (97-02710B) Caliper (8708.30.9323)",
    "vendor": "",
    "at": "2026-12-11T05:06:52.528Z",
    "name": "Caliper",
    "url": "",
    "cost": 90.69,
    "qty": 1,
    "status": "Ordered"
  },
  {
    "id": "k0ipm63",
    "vid": "v2",
    "cardId": "glk23j0",
    "partNo": "NUGEON9702710A (97-02710A) Caliper (8708.30.9323)",
    "vendor": "",
    "at": "2026-12-11T05:06:52.528Z",
    "name": "Caliper",
    "url": "",
    "cost": 90.69,
    "qty": 1,
    "status": "Ordered"
  },
  {
    "id": "nx0jkvo",
    "vid": "v2",
    "cardId": "glk23j0",
    "partNo": "",
    "vendor": "",
    "at": "2026-12-11T05:06:52.528Z",
    "name": "Caliper Shipping",
    "kind": "shipping",
    "url": "",
    "cost": 86.44,
    "qty": 1,
    "status": "Ordered"
  }
] as unknown as Omit<Part, 'vid'>[];

export const CAR_PHOTOS: Record<string, string> = { v1: './demo/cars/mx5.webp', v2: './demo/cars/e30.webp', v3: './demo/cars/z240.webp' };

/** The sample garage plus the demo extras: a photo for each car and the brake-fade job on the E30. */
export function withDemo(g: Garage, TODAY = today(), by: string | null = 'u1'): Garage {
  const shift = new Date(TODAY + 'T00:00:00').getTime() - new Date(BRAKES_WRITTEN + 'T00:00:00').getTime(), move = (t: string) => new Date(new Date(t).getTime() + shift).toISOString();
  const job: Task = { ...BRAKES_TASK, createdBy: by, createdAt: move(BRAKES_TASK.createdAt!), assignee: by || undefined,
    files: BRAKES_TASK.files!.map(f => ({ ...f, at: move(f.at) })), activity: BRAKES_TASK.activity!.map(a => ({ ...a, at: move(a.at), by })) };
  return { ...g,
    vehicles: g.vehicles.map(v => ({ ...v, photo: CAR_PHOTOS[v.id] })),
    boards: { ...g.boards, v2: { ...g.boards.v2, progress: [job, ...g.boards.v2.progress] } },
    parts: [...g.parts, ...BRAKES_PARTS.map(p => ({ ...p, vid: 'v2', at: p.at && move(p.at) }))] };
}
