/**
 * @file <h1>VoteViewer&trade; for Werewolf</h1><p>VoteViewer is a tool you can use to examine the vote tallies during or after a game of
 *	Werewolf on <a href="https://boardgamegeek.com" target="_new">BoardGameGeek.com</a>. You can use its objects to simulate the game
 *	state with respect to players, days, and votes. You can then move backwards and forwards to see how the voting progressed. VoteViewer
 *	also allows you to assign alignments to players, and will add color-coding information to its tallies to match.</p>
 *	<p>It then occurred to me that these JavaScript objects could be used elsewhere, in a new application that someone else might develop.
 *	Thus, I have designed them as a JavaScript module with copious amounts of documentation. If you decide to use VoteViewer classes to
 *	create something new for our hobby, then I hope you find all of this useful.
 * @author Todd Lewis, "Beowulf" on BGG
 * @version 1.3, 26 June 2023
 * @copyright Todd Lewis 2019-2023.
 * @license Non-Profit Open Software License version 3.0 (NPOSL-3.0)
 */

/**
 * A list of our possible alignment values. Their indexes within the array are important, and are used as the alignment value for each player.
 * @constant
 * @type {Array}
 */
const ALIGNMENT = ["Unknown", "Good", "Evil", "Third", "Fourth", "Fifth"];

/**
 * Markup values for the various locations where VoteViewer summaries will be dispalyed. The locations which have built-in support
 *	are WHERE.HTML, WHERE.BGG, and WHERE.CASS.
 * @constant
 * @type {Object} 
 */
const WHERE = {
	/** On an HTML page */
	"HTML": {
		"BOLD_OPEN": "<b>",
		"BOLD_CLOSE": "</b>",
		"HIGHLIGHT_OPEN": '<span class="highlight">',
		"HIGHLIGHT_CLOSE": "</span>",
		"LINK_OPEN": {
			"OPEN": '<a href="',
			"CLOSE": '" target="_new">'
		},
		"LINK_CLOSE": "</a>",
		"STRIKE_OPEN": '<span class="strike">',
		"STRIKE_CLOSE": "</span>",
		"RETURN": "<br />",
		"ALIGNMENT": [
			{
				"OPEN": '<span class="unknown">',
				"CLOSE": "</span>"
			},
			{
				"OPEN": '<span class="good">',
				"CLOSE": "</span>"
			},
			{
				"OPEN": '<span class="evil">',
				"CLOSE": "</span>"
			},
			{
				"OPEN": '<span class="third">',
				"CLOSE": "</span>"
			},
			{
				"OPEN": '<span class="fourth">',
				"CLOSE": "</span>"
			},
			{
				"OPEN": '<span class="fifth">',
				"CLOSE": "</span>"
			}
		]
	},
	/** In a BGG forum post */
	"BGG": {
		"BOLD_OPEN": "[b]",
		"BOLD_CLOSE": "[/b]",
		"HIGHLIGHT_OPEN": "[bgcolor=yellow]",
		"HIGHLIGHT_CLOSE": "[/bgcolor]",
		"LINK_OPEN": {
			"OPEN": "[article=",
			"CLOSE": "]"
		},
		"LINK_CLOSE": "[/article]",
		"STRIKE_OPEN": "[-]",
		"STRIKE_CLOSE": "[/-]",
		"RETURN": "\n",
		"ALIGNMENT": [
			{
				"OPEN": "",
				"CLOSE": ""
			},
			{
				"OPEN": "[color=green]",
				"CLOSE": "[/color]"
			},
			{
				"OPEN": "[color=red]",
				"CLOSE": "[/color]"
			},
			{
				"OPEN": "[color=blue]",
				"CLOSE": "[/color]"
			},
			{
				"OPEN": "[color=orange]",
				"CLOSE": "[/color]"
			},
			{
				"OPEN": "[color=purple]",
				"CLOSE": "[/color]"
			}
		]
	},
	/** In Cassandra chat (HTML 4) */
	"CASS": {
		"BOLD_OPEN": "<b>",
		"BOLD_CLOSE": "</b>",
		"HIGHLIGHT_OPEN": "",
		"HIGHLIGHT_CLOSE": "",
		"LINK_OPEN": {
			"OPEN": "<a href='",
			"CLOSE": "' target='_new'>"
		},
		"LINK_CLOSE": "</a>",
		"STRIKE_OPEN": "<strike>",
		"STRIKE_CLOSE": "</strike>",
		"RETURN": "<br />",
		"ALIGNMENT": [
			{
				"OPEN": "",
				"CLOSE": ""
			},
			{
				"OPEN": "<font color='#008000'>",
				"CLOSE": "</font>"
			},
			{
				"OPEN": "<font color='#ff0000'>",
				"CLOSE": "</font>"
			},
			{
				"OPEN": "<font color='#0000ff'>",
				"CLOSE": "</font>"
			},
			{
				"OPEN": "<font color='#ffa500'>",
				"CLOSE": "</font>"
			}, {
				"OPEN": "<font color='#800080'>",
				"CLOSE": "</font>"
			}
		]
	}
};

/**
 * @class
 * @classdesc VoteParams structures how information should be passed into VoteViewer. Its properties are largely determined by the XML that is
 *	provided by Cassie, but they could be supplied by another process. Note that VoteParams <b>does not</b> contain a property for "voter." The
 *	intention is for VoteParams to be passed as a parameter of {@link Player#castVote} because players cast votes in Werewolf.
 */
class VoteParams {
	/**
	 * Create an empty VoteParams object.
	 * @property {string} articleId The article ID of the BGG post which created this vote.
	 * @property {number} day The zero-based index of the day on which this vote was cast.
	 * @property {boolean} [edited] If the vote was edited. Not used by any process yet, so it is optional.
	 * @property {boolean} isValid Indicates whether enough information has been provided to an instance of VoteParmas to proceed. The minimum requirements
	 *	are a day, a timestamp, and a type.
	 * @property {string} [misc] Any miscellaneous information provided about the vote.
	 * @property {Date} timestamp The time this vote was cast. The XML from Cassie provides the time in not-quite ISO 8601 syntax: "2017-12-18 14:26:12"
	 *	(ISO 8601 without a time zone indicator would be "2017-12-18T14:26:12"). Furthermore, Cassie simply captures the date and time as returned by the
	 *	BGG API, which does not include time zone information. This means Cassie's times are either in Central Standard Time (GMT-06:00) or Central Daylight Time
	 *	(GMT-05:00), depending on the date the vote was cast. VoteParams expects a JavaScript date object, with all of the time zone manipulations already
	 *	having been applied.
	 * @property {string} type Accepted values are "vote" and "unvote."
	 * @property {boolean} [valid] Cassie provides her own definition of "valid." Currently being checked by {@link parseXML}, so isn't really required.
	 * @property {Player} [votee] Instances of {@link StandardVote} will have a votee.
	 */
	get isValid() {
		if (!(this.timestamp instanceof Date)) throw "VoteParams.timestamp is not a Date object.";
		if (this.type !== "vote" && this.type !== "unvote") throw "VoteParams.type is unknown. Expected vote or unvote.";
		if (isNaN(this.day)) throw "VoteParams.day value is missing or is not a number.";
		return true;
	}
}

/**
 * @class
 * @classdesc Class representing a vote.
 */
class Vote {
	/**
	 * Create a vote.
	 * @param {Player} voter The player who cast the vote.
	 * @param {VoteParams} objVoteParams The parameters for this vote that were compiled by the {@link loadXML} function.
	 * @property {number} articleId The article ID of the BGG post which created this vote.
	 * @property {number} day The ID of the day on which this vote was cast.
	 * @property {?boolean} edited If this vote was edited. Not currently used, but the information is available in the XML.
	 * @property {number} id The internally-assigned ID for a vote. Resets to 0 on each new day.
	 * @property {boolean} isActive Indicates if this vote should be considered an active vote for tallies.
	 * @property {boolean} isValid Indicates if this vote is valid, as determined by VoteViewer. If not, a message will be logged to the console.
	 * @property {?string} misc Any miscellaneous information provided in the XML. May not be present for all votes.
	 * @property {Date} timestamp The time the vote was cast.
	 * @property {Player} voter The player who cast the vote.
	 * @property {boolean|Vote} previousVote The previous vote cast by the player. Default is false for the first vote.
	 */
	constructor(voter, objVoteParams) {
		this.id = Vote.COUNT;
		this.isValid = true;
		this.voter = voter;
		this.day = objVoteParams.day;
		this.timestamp = objVoteParams.timestamp;
		this.edited = objVoteParams.edited;
		this.articleId = objVoteParams.articleId;
		if (objVoteParams.misc) {
			this.misc = objVoteParams.misc;
		}
		this.isActive = false;

		let votes = this.voter.votesCast[this.day];
		if (votes.length > 0) {
			this.previousVote = votes[votes.length - 1];
		} else this.previousVote = false;
	}

	/**
	 * Return the number of vote objects that have been created in a single Day. Due to the order in which objects get created by {@link loadXML}, this
	 * number gets reset each time a new Day object is created.
	 * @returns {number} The number of vote objects created so far.
	 * @static
	 * @todo decouple Day and Vote.
	 */
	static get COUNT() {
		return Vote.count;
	}

	/**
	 * Return a string that represents the time the vote was cast, enclosed within the hyperlink code that corresponds to the location the link will be displayed.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @returns {string} The time stamp of the vote formatted as a hyperlink.
	 */
	toString(cWhere) {
		let strResult = this.timestamp.toLocaleTimeString("en-us", { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago", hour12: true, timeZoneName: "short" }) + " on " + this.timestamp.toLocaleDateString("en-us", { timeZone: "America/Chicago" });
		let strTarget = this.articleId;

		if (cWhere === WHERE.HTML) strTarget = "https://boardgamegeek.com/article/" + strTarget + "#" + strTarget;

		return cWhere.LINK_OPEN.OPEN + strTarget + cWhere.LINK_OPEN.CLOSE + strResult + cWhere.LINK_CLOSE;
	}
}

/**
 * @class
 * @extends Vote
 * @classdesc Class representing a standard vote. A standard vote has both a voter, and a votee.
 */
class StandardVote extends Vote {
	/**
	 * Create a standard vote.
	 * @param {Player} voter The player who cast the standard vote
	 * @param {VoteParams} objVoteParams The parameters for this vote that were compiled by the {@link loadXML} function.
	 * @property {boolean} isNightfalled Indicates whether nightfall has been cast on this StandardVote.
	 * @property {Player} votee The player for whom the vote was cast.
	 * @property {number} voteNum The vote number of this vote to display in tallies.
	 */
	constructor(voter, objVoteParams) {
		super(voter, objVoteParams);
		this.votee = objVoteParams.votee;
		this.voteNum = objVoteParams.voteNum;
		this.isNightfalled = false;

		// Game 1853139, article 34870910: Cassie includes votes after nightfall in the XML as valid, even
		// though they're not included in the tally. UPDATE: I only need to worry about the last vote being
		// a Nightfall vote; any vote cast after it will have been declared invalid already.
		if (this.previousVote instanceof Nightfall) this.isValid = false;

		if (this.isValid) {
			this.votee.receiveVote(this);
			Vote.count++;
		} else this.reason = "Attempted vote after nightfall.";
	}

	/**
	 * Return a string that includes who voted for whom and at what time, all formatted as a hyperlink.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @param {boolean} [bAlign=true] Whether the alignment information should be displayed. Defaults to true.
	 * @returns {string} The details of the vote formatted as a hyperlink.
	 */
	toString(cWhere, bAlign = true) {
		return this.voter.toString(cWhere, bAlign) + " voted for " + this.votee.toString(cWhere, bAlign) + " at " + super.toString(cWhere);
	}
}

/**
 * @class
 * @extends Vote
 * @classdesc Class representing a nightfall vote.
 */
class Nightfall extends Vote {
	/**
	 * Create a nightfall vote, which cements a previous vote. Will be invalid if a previous vote is not found.
	 * @param {Player} voter The player who cast the nightfall vote.
	 * @param {VoteParams} objVoteParams The parameters for this vote that were compiled by the {@link loadXML} function.
	 */
	constructor(voter, objVoteParams) {
		super(voter, objVoteParams);

		// Game 1862574, article 27998198: nightfall without previous vote is allowed.
		this.isValid = this.previousVote instanceof StandardVote;
		this.isValid ? Vote.count++ : this.reason = "Nightfall without a previous vote having been cast.";
	}

	/**
	 * Return a string citing a vote for nightfall and at what time, formatted as a hyperlink.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @param {boolean} [bAlign=true] Whether the alignment information should be included. Defaults to true.
	 * @returns {string} The details of the nightfall vote formatted as a hyperlink.
	 */
	toString(cWhere, bAlign = true) {
		return this.voter.toString(cWhere, bAlign) + " voted nightfall at " + super.toString(cWhere);
	}
}

/**
 * @class
 * @extends Vote
 * @classdesc Class representing an unvote.
 */
class Unvote extends Vote {
	/**
	 * Create an unvote, which unvotes a previous vote. Will be invalid if a previous vote is not found.
	 * @param {Player} voter The player who unvoted.
	 * @param {VoteParams} objVoteParams The parameters for this unvote that were compiled by the {@link loadXML} function.
	 */
	constructor(voter, objVoteParams) {
		super(voter, objVoteParams);

		// Now go find the vote that was unvoted.
		this.isValid = this.previousVote instanceof StandardVote;
		this.isValid ? Vote.count++ : this.reason = "Unvote without a previous vote having been cast.";
	}

	/**
	 * Return a string citing an unvote and at what time, formatted as a hyperlink.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @param {boolean} [bAlign=true] Whether the alignment information should be included. Defaults to true.
	 * @returns {string} The details of the unvote formatted as a hyperlink.
	 */
	toString(cWhere, bAlign = true) {
		return this.voter.toString(cWhere, bAlign) + " unvoted at " + super.toString(cWhere);
	}
}

/**
 * @class
 * @extends StandardVote
 * @classdesc Class representing a vote for No Lynch/No Day Kill.
 */
class NoDayKill extends StandardVote {
	/**
	 * Create a vote for No Day Kill and assign it to a special player named "No Day Kill." This is accomplished by creating or referencing
	 * a player of type DayPlayer that does not get added to the game.players collection. This instance of DayPlayer is then added to
	 * objVoteParams as a votee, and finally the constructor for a StandardVote is called.
	 * @param {Player} voter The player who voted for No Day Kill.
	 * @param {VoteParams} objVoteParams The parameters for this vote that were compiled by the {@link loadXML} function.
	 */
	constructor(voter, objVoteParams) {
		let objDay = game.days[objVoteParams.day];
		let objPlayer = objDay.players.getPlayer("No Day Kill");
		if (!objPlayer) objPlayer = objDay.players.addDayPlayer("No Day Kill");
		objVoteParams.votee = objPlayer;
		objVoteParams.voteNum = objDay.votes.numStandardVotes + 1;
		super(voter, objVoteParams);
	}

	/**
	 * Return a string with the details about this vote for No Day Kill, formatted as a hyperlink. A pass-through to the same method
	 * for {@link StandardVote}. Necessary due to the addition of the cWhere parameter.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @param {boolean} [bAlign=true] Whether the alignment information should be included. Defaults to true.
	 * @returns {string} The details of the vote for No Day Kill formatted as a hyperlink.
	 */
	toString(cWhere, bAlign = true) {
		return super.toString(cWhere, bAlign);
	}
}

/**
 * @class
 * @extends Array
 * @classdesc Class representing a collection of Vote objects. It isn't a "Collection" in the VB.NET sense, but rather an Array that
 *	has extra code bolted on to it. I love this paradigm because it enables Votes.forEach().
 */
class Votes extends Array {

	/**
	 * Create a Votes collection (array).
	 * @property {number} numStandardVotes The number of standard votes that have been cast. Does not include unvotes or votes for nightfall,
	 *	but does include votes for No Day Kill.
	 */
	constructor() {
		super();
		this.numStandardVotes = 0;
	}

	/**
	 * Add a vote to the collection.
	 * @param {Vote} objVote A vote object.
	 * @throws Will throw an error if objVote is not a Vote object.
	 */
	push(objVote) {
		if (objVote instanceof Vote) {
			if (objVote instanceof StandardVote) this.numStandardVotes++;
			super.push(objVote);
		} else {
			throw "Error: Votes.push(objVote) only accepts Vote objects. Received: " + JSON.stringify(objVote);
		}
	}

	/**
	 * Get a tally of standard votes in the collection. This value is used for vote tallies.
	 * @param {number} intVote The ID of the currently selected vote. The tally will stop once it reaches and includes the vote with an ID == intVote.
	 * @returns {Object} An object with the number of active votes, and the total number of votes (active or inactive).
	 * @property {number} active The number of active votes up to and including intVote.
	 * @property {number} total The total number of votes, active or inactive, up to and including intVote.
	 */
	tallyStandardVotes(intVote) {
		let objReturn = { "active": 0, "total": 0 };

		this.forEach(function (objVote) {
			if (objVote.id <= intVote) {
				if (objVote instanceof StandardVote) {
					if (objVote.isActive) objReturn.active++;
					objReturn.total++;
				}
			}
		});
		return objReturn;
	}
}

/**
 * @class
 * @classdesc Class representing a player.
 */
class Player {
	/**
	 * Create a new player.
	 * @param {string} strName The player's name.
	 * @property {string} name The player's name.
	 * @property {ALIGNMENT} alignment The player's suspected alignment, as assigned by the user. Corresponds to a value from the ALIGNMENT enumerated constant.
	 * @property {Votes[]} votesCast An array that stores every vote cast by the player during the game. Each element in this array will be a {@link Votes} collection,
	 *	with an entry for each day the player was in the game -- even if that collection is empty.
	 * @property {Votes[]} votesReceived An array that stores every vote received by the player during the game. Each element in this array will b a {@link Votes} collection,
	 *	with an entry for each day the player was in the game -- even if that collection is empty.
	 * @property {number} id A zero-based ID number assigned to the player by VoteViewer. Corresponds to the order in which players were created by {@link loadXML}.
	 */
	constructor(strName) {
		this.name = strName;
		this.alignment = 0;  // unknown
		this.votesCast = [];
		this.votesReceived = [];
		this.id = Player.COUNT;
		Player.count++;  // update count of Player objects
	}

	/**
	 * Cast a vote. What kind of vote will be determined by the contents of objVoteParams. If the vote turns out to be
	 *	invaid, then it is discarded. A message is logged to the console, but the vote is not kept anywhere. A vote is
	 *	considered invaid if it is a nightfall vote or an unvote without a previous vote having been cast.
	 * @param {VoteParams} objVoteParams A JSON object containing the details of this specific vote.
	 * @returns {Vote} An instance of the appropriate vote object.
	 * @throws Expects objVoteParams.type to be "vote" or "unvote." Will throw an error if any other value is encountered.
	 *	Note that nightfall votes, and votes for No Day Kill are of type "vote" with additional informaton provided
	 *  in the "misc" field.
	 * @throws Throws an error if objVoteParams.type is "vote" and objVoteParams.misc is present, but is not "nightfall,"
	 *	"No Lynch," "No Kill," or "No Day Kill."
	 */
	castVote(objVoteParams) {

		let intDay = objVoteParams.day;
		if (!this.votesCast[intDay]) this.votesCast[intDay] = new Votes;

		switch (objVoteParams.type) {
			case "vote":
				if (objVoteParams.votee) {
					var objVote = new StandardVote(this, objVoteParams);
				} else {
					switch (objVoteParams.misc) {
						case "nightfall":
							// nightfall - Cassie will be enforcing no vote changing. This should be for appearances only (displaying the asterisk).
							var objVote = new Nightfall(this, objVoteParams);
							break;
						case "No Day Kill":
						case "No Kill":
						case "No Lynch":
							var objVote = new NoDayKill(this, objVoteParams);
							break;
						default:
							throw "Error: Player.vote(objVoteParams).misc is an unrecognized value. Received: " + objVoteParams.misc;
					}
				}
				break;
			case "unvote":
				// unvote - last vote is no longer current || active.
				var objVote = new Unvote(this, objVoteParams);
				break;
			default:
				throw "Error: Player.vote(objVoteParams) is an unrecognized type. Expected: vote or unvote. Received: " + objVoteParams.type;
		}
		objVote.isValid ? this.votesCast[intDay].push(objVote) : console.log("Vote discarded: https://boardgamegeek.com/article/" + objVote.articleId + "#" + objVote.articleId + ". Reason: " + objVote.reason);
		return objVote;
	}

	/**
	 * Receive a vote from another player. Adds it to the Player.votesReceived array.
	 * @param {Vote} objVote A Vote object.
	 * @returns {Vote} Returns the same Vote object. Not really needed, but here just in case.
	 */
	receiveVote(objVote) {
		let intDay = objVote.day;
		if (!this.votesReceived[intDay]) this.votesReceived[intDay] = new Votes;

		this.votesReceived[intDay].push(objVote);
		return objVote;
	}

	/**
	 * Returns the number of Player objects. This value is used to assign player ID's.
	 * @static
	 * @returns {number} The number of Player objects that have been created so far. Does not include DayPlayer instances!
	 */
	static get COUNT() {
		return Player.count;
	}

	/**
	 * Return a string with the details about this player, formatted for alignment using the markup for where it will be displayed.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @param {boolean} [bAlign=true] Whether the alignment information should be included. Defaults to true.
	 * @returns {string} The player's name formatted for alignment.
	 */
	toString(cWhere, bAlign = true) {
		return bAlign ? cWhere.ALIGNMENT[this.alignment].OPEN + this.name + cWhere.ALIGNMENT[this.alignment].CLOSE : this.name;
	}
};
// Static property (added after class is defined)
Player.count = 0;

/**
 * @class
 * @extends Player
 * @classdesc One unusual aspect of Werewolf is that players can vote for "No Lynch" or "No Day Kill." This results in a valid vote and will be tallied
 *	by Cassie. This is a temporary player that should not appear on game lists. With the DayPlayer class, I am creating a player that will be
 *	added to the Day.Players[] collection only, and it will not be added to the select list or shown in the "not voting" summary. It needs
 *	to appear in tallies though, which is why it is its own class.
 */
class DayPlayer extends Player {
	/**
	 * Create a new DayPlayer. Decrements the value of Player.count so that any instances of DayPlayer do not affect the reported number
	 *	of Player objects that have been created.
	 * @param {string} strName The name for this instance of Day Player. Defaults to "No Day Kill," which is set by Player.castVote().
	 * @property {null} id The ID of a DayPlayer object gets set to null because it shouldn't be needed anywhere.
	 */
	constructor(strName) {
		super(strName);
		this.id = null;
		Player.count--;
	}
}

/**
 * @class
 * @extends Array
 * @classdesc Class representing a collection of Player objects. This isn't a "collection" in the VB.NET sense, but rather an Array
 *	that has extra code bolted on to it. I love this paradigm, as it allows for the use of Players.forEach().
 */
class Players extends Array {
	/**
	 * Create a new Players collection (array).
	 * @property {Object} playersByName An object that will behave like a named node map, with an entry for each player. Allows for
	 *	finding a player by her name, rather than looping through the array examining each Player object for Player.name.
	 * @property {number} numPlayers The number of Player objects contained within this collection. Does not include instances of
	 *	DayPlayer!
	 */
	constructor() {
		super();
		this.playersByName = {};
		this.numPlayers = 0;
	}

	/**
	 * Add a Player object to the collection (array).
	 * @param {Player} objPlayer The player to be added to the collection.
	 * @throws Throws an error if a non-Player object is passed.
	 */
	push(objPlayer) {
		// Only allow Player objects into this array.
		if (objPlayer instanceof Player) {
			super.push(objPlayer);
			if (objPlayer instanceof DayPlayer === false) this.numPlayers++;
		} else {
			throw "Error: Players.push(objPlayer) only accepts Player objects. Received: " + JSON.stringify(objPlayer);
		}
	}

	/**
	 * Add a reference to an existing Player object to this collection. The {@link Game} object has a Players collecction
	 * which contains all of the players in the game. Each {@link Day} object also has its own Players collecion of the
	 * players who are still alive on that day. In order for alignment assignment to work across days, all of these
	 * Player objects need to be the same. Thus, new Player objects are created when they are added to Game.Players, and
	 * references to those Player objects are added to Day.Players.
	 * @param {Player} objPlayer The Player object whose reference is being added to this collection.
	 */
	referencePlayer(objPlayer) {
		let strName = objPlayer.name;
		if (!this.playersByName[strName]) {
			this.push(objPlayer);
			this.playersByName[strName] = objPlayer;
		}
	}

	/**
	 * Return a Player object by specifying the player's name.
	 * @param {string} strName The Player's name.
	 * @returns {Player} The correspondnig Player object, or null if that name is not in the collection.
	 */
	getPlayer(strName) {
		return this.playersByName[strName];
	}

	/**
	 * Add a new Player object to this collection (array).
	 * @param {string} strName The name of the player to be added.
	 * @returns {Player} The new Player object.
	 */
	addPlayer(strName) {
		let objPlayer = new Player(strName);
		this.push(objPlayer);
		this.playersByName[strName] = objPlayer;
		return objPlayer;
	}

	/**
	 * Add a new DayPlayer object to this collection (array).
	 * @param {string} strName The name of the DayPlayer object to be added.
	 * @returns {DayPlayer} The new DayPlayer object.
	 */
	addDayPlayer(strName) {
		let objDayPlayer = new DayPlayer(strName);
		this.push(objDayPlayer);
		this.playersByName[strName] = objDayPlayer;
		return objDayPlayer;
	}

	/**
	 * Retrieve a Player object if it already exists within this collection. If not, then create a new one.
	 * @param {string} strName The name of the player being retrieved/added.
	 * @returns {Player} The Player object representing that player.
	 */
	getAdd(strName) {
		if (this.playersByName[strName]) {
			var objPlayer = this.getPlayer(strName);
		} else {
			var objPlayer = this.addPlayer(strName);
		}
		return objPlayer;
	}

	/**
	 * Sort the collection by players' names, ignoring case.
	 */
	sortByName() {
		super.sort(function (a, b) {
			let nameA = a.name.toLowerCase(); // ignore upper and lowercase
			let nameB = b.name.toLowerCase(); // ignore upper and lowercase
			if (nameA < nameB) {
				return -1;
			} else {
				return 1;
			}
		});
	}

	/**
	 * Sort the collection by players' IDs. Recreates the order in which they were added to the collection.
	 * Only used when generating alignment strings and then restoring alignments, which is done by the
	 * {@link Game} object; the fact that DayPlayer objects do not have IDs is not relevant to the current
	 * implementation.
	 */
	sortById() {
		super.sort(function (a, b) {
			return a.id - b.id;
		});
	}

	/**
	 * Sort the collection by votes. This is the implementation of Longest Held Last Vote (LHLV).
	 */
	sortByVotes() {
		let intDay = game.selectedDay;
		let intVote = game.days[intDay].selectedVote;

		// Define the function that will be passed on to Votes.sort()
		let sortByVotes = function (objPlayerA, objPlayerB) {

			// Longest Held Last Vote is tricky.  I believe I will attempt to implement it like so:
			//	Largest vote total. If there is a tie, then:
			//		Longest Held Last Vote, obtained by examining vote numbers of current votes. If there is still a tie, then:
			//			Last Vote Unvoted;
			//	else a tie (should be at no votes ever received).

			let nvA, nvB, lhAa, lhBa, lhA, lhB;

			// First, total number of votes. tallyStandardVotes() returns an object: {"active": x, "total": y}
			nvA = objPlayerA.votesReceived[intDay].tallyStandardVotes(intVote).active;
			nvB = objPlayerB.votesReceived[intDay].tallyStandardVotes(intVote).active;

			if (nvA < nvB) {
				return 1;
			} else if (nvA > nvB) {
				return -1;
			} else {

				// The two totals are tied. Next we'll have to examine the last active vote. Again, these arrays could be undefined
				//  if the player didn't receive any votes on this day.

				// define a function to determine LHLV
				let getLHLV = function (aVotes) {
					let voteNum = 0;

					// Go through all of the votes, and grab the voteNum of each active vote. Since we go through all of the votes,
					// the last active one visited will be the LHLV.
					aVotes.forEach(function (objVote) {
						if (objVote.id <= intVote) {
							if (objVote.isActive) voteNum = objVote.voteNum;
						}
					});
					return voteNum;
				}

				lhAa = objPlayerA.votesReceived[intDay];
				lhBa = objPlayerB.votesReceived[intDay];

				lhA = getLHLV(lhAa);
				lhB = getLHLV(lhBa);

				if (lhA > lhB) {
					return 1;
				} else if (lhA < lhB) {
					return -1;
				} else {
					// We should only get here if two players have zero active votes against them. In this case, I want
					// to prioritize the person who had the longest held vote that was then unvoted.

					// conditional operator: "if (something) this else that" gets expressed as "something ? this : that"
					lhAa.length > 0 ? lhA = lhAa[lhAa.length - 1].articleId : 0;
					lhBa.length > 0 ? lhB = lhBa[lhBa.length - 1].articleId : 0;

					return lhB - lhA;
				}
			}
		}
		super.sort(sortByVotes);
	}

	/**
	 * Generate an alignment string. An alignment string is one digit per player, in the order players were
	 *  discovered when parsing the game XML. The digit is the index of the player's alignment within the
	 *  constant ALIGNMENT. This value has already been stored within each of the Player objects.
	 * @returns {string} A string representing the alignments of all the players, ready to be encoded.
	 */
	getAlignments() {

		// First, sort by player ID. This will allow for a string that can be reapplied later.
		this.sortById();

		let strResult = "";
		this.forEach(function (objPlayer) {
			strResult += objPlayer.alignment;
		});

		return strResult;
	}

	/**
	 * Return a string listing the players in this collection, formatted for alignment based on where it will be displayed.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @param {boolean} [bAlign=true] Whether the alignment information should be included. Defaults to true.
	 * @returns {string} The list of players' names, formatted for alignment.
	 */
	toString(cWhere, bAlign = true) {
		let strResult = "";
		this.forEach(function (objPlayer) {
			strResult += objPlayer.toString(cWhere, bAlign) + ", ";
		});

		return strResult.slice(0, strResult.length - 2);
	}
}

/**
 * @class
 * @classdesc Class representing a day in the game.
 */
class Day {
	/**
	 * Create a new Day object.
	 * @property {number} id The zero-based ID of this day.
	 * @property {number} dayNum The one-based number of the day.
	 * @property {Players} players The collection of players who are still playing on this day.
	 * @property {Votes} votes The collection of votes that were cast during this day.
	 * @property {number} selectedVote The currently selected vote for displaying tallies.
	 */
	constructor() {
		this.id = Day.COUNT;
		this.dayNum = ++Day.count; // update count of Day objects
		this.players = new Players;
		this.votes = new Votes;
		this.selectedVote = -1;
		Vote.count = 0; // as a new Day dawns, our vote ID's reset.
	}

	/**
	 * Return the number of votes that have been cast. This is a light method wrapper around the Votes collection.
	 * Including it here for when ES6 supports private variables.
	 * @returns {number} The number of votes that have been cast on this day.
	 */
	numVotes() {
		return this.votes.length;
	}

	/**
	 * Add a vote to this day (its Votes collection). This is a light wrapper around the Votes collection.
	 * Including it here for when ES6 supports private variables.
	 * @param {Vote} objVote The vote to be added.
	 * @returns {number} The number of the vote, which is not its ID.
	 */
	addVote(objVote) {
		this.votes.push(objVote);
		return objVote.numVote;
	}

	/**
	 * Move back to the start of the votes collection.
	 */
	moveStart() {
		while (this.selectedVote > -1) {
			this.moveBack();
		}
	}

	/**
	 * Move backwards in the votes by one vote. This is not the same thing as unvoting, because all that happens when
	 * {@link loadXML} is called. This deactivates the currently-selected vote, and re-activates the previous vote cast
	 *  by that player.
	 * @returns {Vote|boolean} The newly-selected Vote object, or false if at the beginning.
	 */
	moveBack() {
		let intVote = this.selectedVote--;
		let objVote = this.votes[intVote];

		objVote.isActive = false;
		if (objVote.previousVote) {
			objVote.previousVote.isActive = true;
			if (objVote instanceof Nightfall) objVote.previousVote.isNightfalled = false;
		}

		// intVote was the newly-deactivated vote. If it wasn't 0, then there's at least one vote before it.
		if (intVote > 0) {
			return this.votes[--intVote];
		} else return false;
	}

	/**
	 * Move to a specific vote in the day's collection. Will move forwards or backwards
	 *  relative to selectedVote.
	 * @param {number} intVote The zero-based ID of the vote.
	 * @returns {Vote|boolean} The selected vote, or false if moved to the beginning.
	 */
	moveTo(intVote) {
		let objReturn;
		if (intVote > this.selectedVote) {
			while (this.selectedVote < intVote) {
				objReturn = this.moveForward();
			}
		} else {
			while (this.selectedVote > intVote) {
				objReturn = this.moveBack();
			}
		}
		return objReturn;
	}

	/**
	 * Move forward by one vote for the currently selected day. This is not the same thing as casting a vote, because all
	 *  that happens when {@link loadXML} is called. This activates a specifc vote, and deactivates the previous vote the
	 *  player may have cast.
	 * @returns {Vote} The newly-activated Vote object.
	 */
	moveForward() {
		let intVote = ++this.selectedVote;
		let objVote = this.votes[intVote];

		objVote.isActive = true;
		if (objVote.previousVote) objVote.previousVote.isActive = false;

		// Now I need to account for nightfall votes.
		if (objVote instanceof Nightfall) {
			objVote.previousVote.isActive = true;
			objVote.previousVote.isNightfalled = true;
		}
		return objVote;
	}

	/**
	 * Move to the end of the vote tally for the day, activating each vote along the way.
	 * @returns {Vote} The last vote of the day.
	 */
	moveEnd() {
		let lastVote = this.votes.length - 1;
		let objVote;

		while (this.selectedVote < lastVote) {
			objVote = this.moveForward();
		}
		return objVote;
	}

	/**
	 * Create the tally of votes. Uses Day.selectedVote as the endpoint. Includes formatting for alignment.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @param {boolean} [bAlign=true] Whether the alignment information should be displayed. Defaults to true.
	 * @param {boolean} [bPrevious=true] Whether the previous votes should be diplayed. Defaults to true.
	 * @returns {string} The tally for the current day up to and including selectedVote, including alignment formatting.
	 */
	tally(cWhere, bAlign = true, bPrevious = true) {

		let intDay = this.id;
		let intVote = this.selectedVote;
		let strResult = "Player (" + this.players.numPlayers + "/" + game.players.length + ") - # - Voted by" + cWhere.RETURN + cWhere.RETURN;

		// Sort our players array by votes
		this.players.sortByVotes();

		let objVote = this.votes[intVote];
		let highlightId = intVote; // Also works for StandardVotes.
		if (objVote instanceof Nightfall) highlightId = objVote.previousVote.id;
		if (objVote instanceof Unvote) highlightId = objVote.previousVote.id;

		// Display our sorted results.
		this.players.forEach(function (objPlayer) {

			// tallyStandardVotes returns an object like this: {"active": x, "total": y}
			// Adding conditionals to hide previous votes if that setting has been asserted, 2 SEP 19.
			if ((bPrevious && objPlayer.votesReceived[intDay].tallyStandardVotes(intVote).total > 0) || (!bPrevious && objPlayer.votesReceived[intDay].tallyStandardVotes(intVote).active > 0)) {
				strResult += cWhere.BOLD_OPEN + objPlayer.toString(cWhere, bAlign) + cWhere.BOLD_CLOSE + " - " + objPlayer.votesReceived[intDay].tallyStandardVotes(intVote).active + " - ";
				objPlayer.votesReceived[intDay].forEach(function (objVote) {
					if (objVote.id <= intVote) {
						if (bPrevious || (!bPrevious && objVote.isActive)) {
							let strTemp = objVote.voter.name;
							if (objVote.isNightfalled) strTemp += "*";
							strTemp += "(" + objVote.voteNum + ")";
							if (!objVote.isActive) {
								strTemp = cWhere.STRIKE_OPEN + strTemp + cWhere.STRIKE_CLOSE;
							}
							if (bAlign) strTemp = cWhere.ALIGNMENT[objVote.voter.alignment].OPEN + strTemp + cWhere.ALIGNMENT[objVote.voter.alignment].CLOSE;

							// Highlight the selected vote.
							if (objVote.id == highlightId) strTemp = cWhere.HIGHLIGHT_OPEN + strTemp + cWhere.HIGHLIGHT_CLOSE;
							strResult += strTemp + ", ";
						}
					}
				});
				strResult = strResult.slice(0, strResult.length - 2) + cWhere.RETURN;
			}
		});

		// Include list of players who haven't voted or have unvoted.
		strResult += cWhere.RETURN + this.notVoting(cWhere, bAlign);
		return strResult;
	}

	/**
	 * Generate a list of players who haven't yet voted, or who have voted and then unvoted. Includes formatting for alignment, as well as a list of non voters.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @param {boolean} [bALign=true] Whether the alignement information should be included. Defaults to true.
	 * @returns {string} A list of players who do not currently have an active vote, formatted for alignment.
	 */
	notVoting(cWhere, bAlign = true) {

		let intDay = this.id;
		let intVote = this.selectedVote;
		let aVotes = this.votes.slice(0, intVote + 1);
		let aPlayers = [];
		let strResult = "Not voting: ";

		// Create an array of players for this day. What's great is that the Day.Players collection has no duplicates.
		this.players.forEach(function (objPlayer) {
			aPlayers.push(objPlayer.name);
		});

		aVotes.forEach(function (objVote) {
			// now go through the votes, and remove (splice) a player's name from the array if she has an active vote up to intVote.
			let intIndex = aPlayers.indexOf(objVote.voter.name);
			if (intIndex > -1 && objVote.voter.votesCast[intDay].tallyStandardVotes(intVote).active > 0) aPlayers.splice(intIndex, 1);
		});

		if (aPlayers.length > 0) {
			aPlayers.sort(function (a, b) {
				let nameA = a.toLowerCase(); // ignore upper and lowercase
				let nameB = b.toLowerCase(); // ignore upper and lowercase
				if (nameA < nameB) {
					return -1;
				} else {
					return 1;
				}
			});
			aPlayers.forEach(function (strPlayer) {
				let objPlayer = this.players.getPlayer(strPlayer);
				if (objPlayer instanceof DayPlayer === false) strResult += objPlayer.toString(cWhere, bAlign) + ", ";
			}, this);
			strResult = strResult.slice(0, strResult.length - 2);
		} else {
			strResult += "N/A";
		}

		return strResult;
	}

	/**
	 * Create the inverted tally of votes. Uses Day.selectedVote as the endpoint. Includes formatting for alignment, as well as a list of non voters.
	 * @param {constant} cWhere Where the tally will be displayed. See {@link WHERE}.
	 * @param {boolean} [bAlign=true] Whether the alignment information should be displayed. Defaults to true.
	 * @returns {string} The inverted tally for the current day up to and including selectedVote, including alignment formatting.
	 */
	invertTally(cWhere, bAlign = true) {

		let intDay = this.id;
		let intVote = this.selectedVote;
		let strResult = "Voter - # - Voted on" + cWhere.RETURN + cWhere.RETURN;

		// This array just got sorted by votes, now we need to sort by name.
		this.players.sortByName();

		// The other thing I need to know is when to highlight the current vote. I think the easiest way is to do it up front:
		let objVote = this.votes[intVote];
		let highlightId = intVote; // Also works for StandardVotes.
		if (objVote instanceof Nightfall) highlightId = objVote.previousVote.id;
		if (objVote instanceof Unvote) highlightId = objVote.previousVote.id;

		// Display our sorted results.
		this.players.forEach(function (objPlayer) {
			if (objPlayer.votesCast[intDay].tallyStandardVotes(intVote).total > 0) {	// we won't show any players who didn't cast any votes at all.  For now.
				strResult += cWhere.BOLD_OPEN + objPlayer.toString(cWhere, bAlign) + cWhere.BOLD_CLOSE + " - " + objPlayer.votesCast[intDay].tallyStandardVotes(intVote).total + " - ";
				objPlayer.votesCast[intDay].forEach(function (objVote) {
					if (objVote.id <= intVote) {
						if (objVote instanceof StandardVote) {
							let strTemp = objVote.votee.name;
							if (objVote.isNightfalled) strTemp += "*";
							strTemp += "(" + objVote.voteNum + ")";
							if (!objVote.isActive) {
								strTemp = cWhere.STRIKE_OPEN + strTemp + cWhere.STRIKE_CLOSE;
							}
							if (bAlign) strTemp = cWhere.ALIGNMENT[objVote.votee.alignment].OPEN + strTemp + cWhere.ALIGNMENT[objVote.votee.alignment].CLOSE;

							// Highlight the selected vote.
							if (objVote.id == highlightId) strTemp = cWhere.HIGHLIGHT_OPEN + strTemp + cWhere.HIGHLIGHT_CLOSE;
							strResult += strTemp + ", ";
						}
					}
				});
				strResult = strResult.slice(0, strResult.length - 2) + cWhere.RETURN;
			}
		});

		// Include list of players who haven't voted or have unvoted.
		strResult += cWhere.RETURN + this.notVoting(cWhere, bAlign);
		return strResult;
	}

	/**
	 * Return the number of Day objects that have been created.
	 * @returns {number} The number of Day objects created so far.
	 * @static
	 */
	static get COUNT() {
		return Day.count;
	}
}
// Static property (added after class is defined)
Day.count = 0;

/**
 * @class
 * @extends Array
 * @classdesc Class representing a collection of Day objects. This isn't a "collection" in the VB.NET sense, but rather an Array
 *	that has extra code bolted on to it. I love this paradigm, as it allows for the use of Days.forEach().
 */
class Days extends Array {
	/**
	 * Add a day to the collection.
	 * @param {Day} objDay A Day object.
	 * @throws Will throw an error if objDay is not a Date object.
	 */
	push(objDay) {
		if (objDay instanceof Day) {
			super.push(objDay);
		} else {
			throw "Error: Days.push(objDay) only accepts Day objects. Received: " + JSON.stringify(objDay);
		}
	}

	/**
	 * Create a new Day object and add it to the collection.
	 * @returns {Day} The newly-created Day object.
	 */
	addDay() {
		let objDay = new Day;
		this.push(objDay);
		return objDay;
	}
}

/**
 * @class
 * @classdesc Class representing the game. Any data or functions that didn't fit well elsehwere ended up in here.
 */
class Game {
	/**
	 * Create a new Game object.
	 * @param {number} intGameNum The number of the game.
	 * @param {string} env The environment in which the page is currently running. Expected "dev" or "prod."
	 * @property {number} id The number of the game.
	 * @property {string} xmlVoteLog The location of the XML file being loaded.
	 * @property {string} xmlBGGThread The URI of the game on boardgamegeek.com.
	 * @property {string} name The name of the game on BGG.
	 * @property {string} tiebreak The method being used to determine voting tiebreaks. Currently the only option supported
	 *	is Longest Held Last Vote, or "LHLV."
	 * @property {Players} players A collection of Player objects representing everyone in the game.
	 * @property {Days} days A collection of Day objects, for all of the days that have been currently played in the game, according to Cassie.
	 * @property {number} selectedDay The currently selected Day for tallying purposes.
	 */
	constructor(intGameNum, env) {
		this.id = intGameNum;
		if (env == "dev") {
			this.xmlVoteLog = intGameNum + ".xml";
		} else {
			this.xmlVoteLog = "https://cassandrawerewolf.com/game/" + intGameNum + "/votes/xml";
		}
		this.xmlBGGThread = "https://www.boardgamegeek.com/xmlapi2/thread?id=" + intGameNum + "&count=00";
		this.name = "";
		this.tiebreak = "LHLV";
		this.players = new Players;
		this.days = new Days;
		this.selectedDay = 0;
		this.bShowPreviousVotes = true;
		this.bExportInvertedTally = true;
		this.bExportAlignment = false;
	}

	/**
	 * A Game's Players collection will never have a Day Player added to it. It will always reflect the real players who are in the game.
	 * @property {string} numPlayers The number of players in the game.
	 */
	get numPlayers() {
		return this.players.length;
	}

	/**
	 * A customized version of Base64 encoding. First, Base64 encoding of text usually uses an 8-bit binary string representing the
	 * character, e.g. its UTF-8 value or its ASCII value. It concatenates them all together, and then divides that string into 6-bit values.
	 * Those 6-bit values are converted back into a number which is used to lookup a character in a known string. If the encoding runs out of
	 * 6-bit values then padding is provided and indicated by a 65th character to help decoding know where the data ends.
	 * 
	 * Here's where this implementation differs: first, there are only four possible values for {@link ALIGNMENT}; I can readily turn those into crumbs
	 * (2-bit values) and then concatenate those. Second, I am going to use a URL-safe alphabet. Third, I know the length of the data being
	 * sent and later received (game.players.length, or Player.COUNT), so that extra padding step is not required.
	 * 
	 * UPDATE 6/29/23: I am adding a second version of encoding to support up to eight possible values for {@link ALIGNMENT}, although only
	 * six will be used. That means there could be up to three bits of alignment data per player.
	 * @param {string} s The string to be encoded. Expects the output from Players.getAlignments.
	 * @returns {string} The encoded string.
	 */
	b64ce(s) {

		/**
		 * Define a URL-safe alphabet, no padding character required. Specifically, no characters change
		 * if the value is URL-encoded. A plus sign would be changed.
		 * @constant
		 */
		const MAP = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

		// array of bit values to use by default (version 1)
		let aBStr = ["00", "01", "10", "11"];  // array of binary strings representing the four alignments.
		let l = 2; // the length of these atomic strings.

		// v1 strings will contain only numbers from 0 to 3. If numbers 4 to 7 are present then
		// use the values for v2 encoding.
		if (/[4567]/.test(s)) aBStr = ["000", "001", "010", "011", "100", "101", "110", "111"];

		let strTemp = "";
		for (let i = 0; i < s.length; i++) {
			strTemp += aBStr[s.charAt(i)];
		}

		// Pad to a multiple of 6. Right-padding so that when a string is decrypted, values can be assigned from left to right
		// until we've reached the end of game.players. Any padding characters will be ignored.
		strTemp += "0".repeat(Math.ceil(strTemp.length / 6) * 6 - strTemp.length);

		let strResult = "";
		while (strTemp.length > 0) {
			strResult += MAP.charAt(parseInt(strTemp.substring(0, 6), 2));
			strTemp = strTemp.substring(6);
		}

		return strResult;
	}

	/**
	 * Decode a previously encoded alignment string. Only works for strings encoded with {@link b64ce}.
	 * 
	 * UPDATE 6/29/23 I am adding a second version of encoding to support up to eight possible values for {@link ALIGNMENT}, although only
	 * six will be used. That means there could be up to three bits of alignment data per player. Since I know the number of players in
	 * the game, I can determine which version of encoding was used and select the proper decoding method.
	 * @param {string} s The encoded string to be decoded.
	 * @param {number} n The number of players in the game.
	 * @returns {string} The decoded string, which should be the players' alignments when the players are ordered by ID.
	 */
	b64cd(s, n) {

		/**
		 * Define a URL-safe alphabet, no padding character required. Specifically, no characters change
		 * if the value is URL-encoded. A plus sign would be changed.
		 * @constant
		 */
		const MAP = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";  // URL-safe alphabet, no padding required.

		// Big step here. Knowing the number of players in the game, I can determine which version of encoding was used.
		// alignmentString.length * 3 - numPlayers < 3
		// If true, then version 1 was used and every 2 characters (string representation of bits) represents a player's alignment.
		// If not, then every three characters represents a player's alignment.

		let l = s.length * 3 - n < 3 ? 2 : 3;

		let strBin = "";
		let strResult = "";

		for (let i = 0; i < s.length; i++) {
			let strTemp = MAP.indexOf(s.charAt(i)).toString(2);
			strBin += "0".repeat(6 - strTemp.length) + strTemp;
		}

		while (strBin.length > 0) {
			strResult += parseInt(strBin.substring(0, l), 2);
			strBin = strBin.substring(l);
		}

		return strResult;
	}

	/**
	 * Initialize the game. This method is called at the end of {@link parseXML}. Now that everything is loaded, it is time for some housekeeping.
	 * The only items that weren't created were votesCast and votesReceived players who were still alive on a given day, but failed to participate
	 * (vote or be voted). If those arrays don't get created, then the tally() and invTally() functions will fail.<br /><br />
	 *
	 * There's also the need to now initialize the user-facing elements, wherever those may be. I've added a call to an external function init()
	 * to do just that, but I don't like the structure of the game object calling an external function.
	 * @todo Figure out a way to proxy the call to init() somewhere else. Maybe as a callback function from {@link parseXML}.
	 */
	init() {
		this.days.forEach(function (objDay, i) {
			objDay.players.forEach(function (objPlayer) {
				if (!objPlayer.votesCast[i]) objPlayer.votesCast[i] = new Votes;
				if (!objPlayer.votesReceived[i]) objPlayer.votesReceived[i] = new Votes;
			});
		});

		// I'm trying to separate game objects from the interface. The game is now properly initialized, and I can now initialize the web
		// components -- about which the game is ignorant. This allows these objects to be ported over to other interfaces in the future.
		init();
	}
}

/**
 * Load the game data. I think I want to create this as a load object, and then pass it into Game. First, I'll have to define an interface
 * that Game can call on a load object. That way in the future someone can pull data from somewhere else and pass it into Game, should the
 * data come from something other than Cassie.<br /><br />
 *
 * loadXMLDoc creates two XMLHttpRequests: one for Cassie to retrieve the vote log XML, and one to the BGG XML API2 to retrieve the game's name.
 * These requests are then assigned event listeners, with event handlers being defined later.
 * @async
 */
function loadXMLDoc() {
	let xhr = new XMLHttpRequest();
	xhr.withCredentials = true;
	xhr.addEventListener("load", parseXML);
	xhr.open("GET", game.xmlVoteLog, true);
	xhr.overrideMimeType("text/xml");
	xhr.send();

	// now get the thread detail for the game's name
	let xhr2 = new XMLHttpRequest();
	xhr2.addEventListener("load", parseBGGXML);
	xhr2.open("GET", game.xmlBGGThread, true);
	xhr2.send();
};

/**
 * Parse the vote log XML obtained from Cassie. This is an event handler that was attached to an XMLHttpRequest event listener by {@link loadXML}.
 * <b>IMPORTANT:</b> This is the only function in the library that assumes it is being displayed on a web page, due to the confirmation dialog
 * that gets displayed if there is not a valid Cassie session within the browser.
 * @param {Object} xml The XMLHttpRequest response from Cassie.
 */
function parseXML(xml) {
	let xmlDoc = xml.target.responseXML;

	if (!xmlDoc) {
		let goCassie = confirm("You must first log into Cassie and store a cookie in order for VoteViewer to retrieve the vote log. Press OK to be redirected to Cassie, and then come back here when you're done.");
		if (goCassie) {
			if (!strGame) {  // strGame is null, which means there wasn't a gameId passed in by URL. Going back will redisplay the prompt for a game ID unless I push a new entry.
				history.pushState("first load", null, "http://gamedecay.com/voteviewer.html?g=" + game.id);
			}
			document.location.href = "https://cassandrawerewolf.com/index.php?login=true";
		}
	} else {
		let xmlVotelog = xmlDoc.getElementsByTagName("votelog")[0];
		xmlVotelog.childNodes.forEach(function (xmlDay) {	// NodeLists behave as arrays. NamedNodeMaps do not.
			if (xmlDay.nodeType == 1) {	// element type
				let objDay = game.days.addDay();
				xmlDay.childNodes.forEach(function (xmlVote) {	// NodeList
					if (xmlVote.nodeType == 1) {	// element type
						switch (xmlVote.nodeName) {	// voting || not voting
							case "vote":
								let objVoteParams = new VoteParams;
								objVoteParams.day = objDay.id;
								for (let i = 0; i < xmlVote.attributes.length; i++) {	// xmlVote.attributes is a NamedNodeMap, so no forEach(). type, valid, edited.
									let xmlAttr = xmlVote.attributes[i];
									switch (xmlAttr.nodeName) {
										case "valid":
										case "edited":
											xmlAttr.nodeValue === "Yes" ? objVoteParams[xmlAttr.nodeName] = true : objVoteParams[xmlAttr.nodeName] = false;
											break;
										default:
											objVoteParams[xmlAttr.nodeName] = xmlAttr.nodeValue;
									}
								}
								let objPlayer;	// Need this here or else objPlayer will not be visible by objPlayer.castVote due to its function scope.
								xmlVote.childNodes.forEach(function (xmlVoteDetail) {	// voter, [votee || misc], timestamp, article_id
									if (xmlVoteDetail.nodeType == 1) {	// element type
										let xmlElement = xmlVoteDetail.firstChild.nodeValue;
										switch (xmlVoteDetail.nodeName) {
											case "voter":
												// I want to create a player in game.players if that person doesn't already exist
												objPlayer = game.players.getAdd(xmlElement);

												// But now I don't need Day to create new players. I only need Day to have a reference
												// to a Player in the game.Players() collection.
												objDay.players.referencePlayer(objPlayer);
												break;
											case "votee":
												objVoteParams.votee = game.players.getAdd(xmlElement);
												objDay.players.referencePlayer(objVoteParams.votee);
												objVoteParams.voteNum = objDay.votes.numStandardVotes + 1;
												break;
											case "article_id":	// Need to get rid of the underscore.
												objVoteParams.articleId = parseInt(xmlElement, 10);
												break;
											case "timestamp":
												let voteTime = new Date(xmlElement.replace(/ /, "T") + "-06:00"); // "2017-12-18T14:26:12-06:00" where -06:00 is the offset for CST

												// Adjust for Daylight Savings Time which is determined by the date in timestamp (unexpected).
												let dstCheck = voteTime.toLocaleTimeString("en-us", { timeZone: "America/Chicago", timeZoneName: "short" });
												if (dstCheck.charAt(dstCheck.length - 2) == "D") {
													voteTime.setHours(voteTime.getHours() - 1);
												}
												objVoteParams.timestamp = voteTime;
												break;
											default:	// misc
												objVoteParams[xmlVoteDetail.nodeName] = xmlElement;
										}	// property check
									}	// element check for vote details
								});	// vote details loop

								// Only valid votes for now. This is "Cassie valid." The vote can still be invalidated by VoteViewer
								// e.g. nightfall or unvote without a previous vote that same day.
								if (objVoteParams.valid && objVoteParams.isValid) {
									let objVote = objPlayer.castVote(objVoteParams);
									if (objVote.isValid) objDay.addVote(objVote);	// adding conditional in case of nightfall or unvote that wasn't valid.
								} else {
									let articleId = objVoteParams.articleId;
									if (objVoteParams.edited) objVoteParams.misc = "Vote was edited";
									console.log("Vote discarded: https://boardgamegeek.com/article/" + articleId + "#" + articleId + ". Reason: " + objVoteParams.misc);
								}	// "Cassie valid" check.
								break;
							case "notvoting":
								xmlVote.childNodes.forEach(function (xmlPlayer) {	// NodeList of players who didn't vote
									if (xmlPlayer.nodeType == 1) {	// element type
										let objPlayer = game.players.getAdd(xmlPlayer.firstChild.nodeValue);
										objDay.players.referencePlayer(objPlayer);
									}	// element check for vote details
								});	// notvoters loop
								break;
							default:
								throw "Error: parseXML expects node names of \"vote\" or \"notvoting\". Received: " + xmlVote.nodeName;
						}	// vote || notvoting
					}	// element check for votes/notvoting
				});	// votes loop
			}	// element check for days
		});	// days loop

		// With all of our XML parsed and loaded into objects, we can initialize the game!
		game.init();
	}	// parseXML()
}

/**
 * Parse the BGG XML API2 data for the name of the game. This is an event handler that was attached to an
 * XMLHttpRequest event listener by {@link loadXML}.
 * @param {Object} xml The XMLHttpRequest response from boardgamegeek.com.
 */
function parseBGGXML(xml) {

	let xmlDoc = xml.target.responseXML;
	game.name = xmlDoc.getElementsByTagName("subject")[0].textContent;

	// Set game information
	let strBGG = "https://boardgamegeek.com/thread/" + game.id;
	let strCassie = "https://cassandrawerewolf.com/game/" + game.id;

	let div = document.getElementById("divGame"); // retrieves first instance. Required for Firefox.
	div.innerHTML = '<b>' + game.name + '</b><br /><a href="' + strBGG + '" target="_new">' + strBGG + '</a><br /><a href="' + strCassie + '" target="_new2">' + strCassie + '</a>';
}