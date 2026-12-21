// Remote calls: run a PHP function of the page this script is on (php/remote_call.php)
// and use its result, for example the player search box in the menu, the chat pages
// and the game editing dialogs.
//
//   agent.call(url, serverFunction, target, arg1, arg2, ...)
//
//   url             where to send the call; '' means this page (this_url, which
//                   php/remote_call.php writes into the page just before this script)
//   serverFunction  the PHP function to run; it must be in that file's permission map
//   target          what to do with the answer:
//                     the id of an element: its content becomes the answer
//                     the name of a function: it is called with the answer (JSON is
//                       parsed first)
//                     '': nothing; use the returned Promise instead
//   arg1, ...       the function's arguments; objects and arrays are sent as JSON
//
// Returns a Promise of the answer (the text, or the parsed JSON), so a caller can wait
// for it: agent.call('', 'reset_room', '', id).then(...). On an error answer it shows
// the same alert as before and resolves with undefined.
//
// A static file, so browsers download it once (assets/js/.htaccess).

var agent = {
  call: function (url, serverFunction, target) {
    var body = new URLSearchParams();
    body.append('aa_afunc', 'call');
    body.append('aa_sfunc', serverFunction);
    for (var i = 3; i < arguments.length; i++) {
      var arg = arguments[i];
      body.append('aa_sfunc_args[]', (typeof arg === 'object') ? JSON.stringify(arg) : String(arg));
    }

    return fetch(url || this_url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Cassy-Request': '1' }, // proves it came from a Cassy page (php/csrf.php)
      body: body
    }).then(function (response) {
      if (!response.ok) {
        alert('There was a problem with the request.');
        return undefined;
      }
      var isJson = (response.headers.get('Content-Type') || '').indexOf('application/json') === 0;
      return response.text().then(function (text) {
        return agent.deliver(target, text, isJson);
      });
    }, function () {
      return undefined; // no connection (or the page is being left): stay quiet
    });
  },

  // Hands the answer to the target; returns it (parsed when it is JSON).
  deliver: function (target, text, isJson) {
    var answer = text;
    if (isJson) {
      try { answer = JSON.parse(text); } catch (e) {}
    } else {
      // Old pages' text answers may carry \" for a quote (from long-gone PHP
      // "magic quotes"); they have always been shown as plain quotes.
      text = text.replace(/\\"/g, '"');
      answer = text;
      // A text answer that is valid JSON (a number, "true") still reaches a callback
      // parsed, as before; one that isn't, or is false, 0 or "", stays text.
      try {
        var parsed = JSON.parse(text);
        if (parsed) answer = parsed;
      } catch (e) {}
    }

    if (!target) return answer;

    var element = document.getElementById(target);
    if (element) {
      element.innerHTML = text;
      return answer;
    }

    if (typeof window[target] === 'function') {
      window[target](answer);
    }
    return answer;
  }
};
