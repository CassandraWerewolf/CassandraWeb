//alert ("Laoding edit_profile.js")

var xmlHttp
var element
if ( myURL == "/profile/"+player || myURL == "/dev_profile/"+player ) {
  var dir = "../"
} else {
  var dir = ""
}
dir = "/players/";

function clear_edit() {
show_busy()
element = "edit_space"
var url=dir+"edit_profile.php"
xmlHttp=GetXmlHttpObject(stateChanged)
xmlHttp.open("GET", url , false)
xmlHttp.setRequestHeader("X-Cassy-Request", "1") // proves it came from a Cassy page (php/csrf.php)
xmlHttp.send(null)
hide_busy()
} 


function edit_field(field) {
show_busy()
element = "edit_space"
var url=dir+"edit_profile.php?q=edit&field="+field+"&user_id="+player_id
xmlHttp=GetXmlHttpObject(stateChanged)
xmlHttp.open("GET", url , false)
xmlHttp.setRequestHeader("X-Cassy-Request", "1") // proves it came from a Cassy page (php/csrf.php)
xmlHttp.send(null)
hide_busy()
} 

// "Refresh from BGG": the server fetches the avatar and answers with the edit box's
// message and the new avatar row (edit_profile.php, q=avatar_refresh).
function refresh_avatar() {
show_busy()
fetch(dir+"edit_profile.php?q=avatar_refresh", { method: "POST", headers: { "X-Cassy-Request": "1" } })
  .then(function (r) { if ( ! r.ok ) { throw new Error(r.status) } return r.json() })
  .then(function (d) {
    document.getElementById("edit_space").innerHTML = d.message
    document.getElementById("avatar_td").innerHTML = d.row
  })
  .catch(function () { document.getElementById("edit_space").innerHTML = "Something went wrong. Please reload the page and try again." })
  .finally(hide_busy)
}

function submit_field() {
show_busy()
field = document.edit_form.field.value
value = escape(document.edit_form.elements[1].value)
element = field+"_td"
var url=dir+"edit_profile.php?q=submit&field="+field+"&value="+value+"&user_id="+player_id
xmlHttp=GetXmlHttpObject(stateChanged)
xmlHttp.open("GET", url , false)
xmlHttp.setRequestHeader("X-Cassy-Request", "1") // proves it came from a Cassy page (php/csrf.php)
xmlHttp.send(null)
hide_busy()
clear_edit()
}
