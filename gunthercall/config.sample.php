<?php
// Optional settings. Rename this file to config.php and fill in ONE relay.
// Without a relay, calls still work on most home networks, but some
// (strict offices, some mobile networks) will not connect.
return [
    // Option A: Cloudflare. dash.cloudflare.com > Realtime > TURN Server > create a key.
    'cloudflare_key_id'    => '',
    'cloudflare_api_token' => '',

    // Option B: Metered. Domain looks like yourname.metered.live
    'metered_domain'  => '',
    'metered_api_key' => '',

    // Option C: any other TURN server.
    // 'turn_servers' => [['urls' => ['turn:example.com:3478'], 'username' => '', 'credential' => '']],

    // Only these rooms may use the relay (a room is the part of the link after #).
    // Other rooms still work, but connect directly or not at all. Empty = every room.
    'relay_rooms' => [],

    // To keep strangers out completely, list the only rooms that may exist.
    'allowed_rooms' => [],
];
