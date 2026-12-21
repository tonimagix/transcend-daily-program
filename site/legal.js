/* The privacy notice, the terms of use and the disclaimer. Guests open them from the bottom of every page.

   This is the general version: plain words, short sections, no company name, no address. It describes what the app
   really does, so if the app changes what it collects, change this file with it.

   Still to come: the version read by the company's legal counsel, which names the company, its address and a contact,
   and says how long ratings and counts are kept. For that version, fill WHO and KEEP and use {company}, {address},
   {email} and {keep} in the texts. A word in curly brackets whose value is empty shows as a marked gap, and the
   release check fails (tests/browser/legal.py), so a gap can never reach guests by accident. */
window.TC_LEGAL = {
  updated: "December 21, 2026",
  who: {
    company: "",     // the legal name of the company behind the app (not used in the general version)
    address: "",     // its postal address
    email: ""        // where a guest can write with a privacy question
  },
  keep: "",          // one sentence: how long ratings and usage counts are kept, and what happens then
  privacy: {
    label: "Privacy", title: ["Your", "privacy"],
    lead: "This app is your daily program on board. On some cruises you open it with your name and stateroom number, once. There is no password and no account. We never ask for your location.",
    parts: [
      { h: "Who is responsible", p: ["This app is provided by the operator of your ship. Questions about your privacy are welcome at the front desk on board."] },
      { h: "What we do not collect", l: [
        "Your email address or phone number.",
        "Your location. The app never asks for it.",
        "Anything for advertising. We show no ads and we do not sell data.",
        "Cookies. The guest app sets none."] },
      { h: "What we do collect", l: [
        "On cruises with a sign in: your name and stateroom number, from the guest list of your cruise. We use them to open the program of your cruise, and to see whether you have already answered the question in the middle of the cruise and the review at the end, so that you are not asked twice. The ship's team can see that you answered. If you answer without your name, nobody can see what you answered.",
        "Ratings you choose to send: the stars, the topic, your comment, and the day and port. They carry no name. The ship's team reads them to make your cruise better. If you write personal details into a comment, we will see them.",
        "Your review in the last days of the cruise, if you send one: your ratings, your comment, and the day and port. You decide whether it is anonymous or carries your name and stateroom number. With a name, the ship's team can see who wrote it.",
        "Your answer, if you give one, when the app asks in the middle of the cruise whether you are enjoying it: the answer you tap, a comment if you add one, and the day and port. It carries no name. You can close the question without answering.",
        "Counts of how the app is used: which sections, days, events and city pages are opened, taps on the map and partner buttons, the text size, and whether the app was added to a home screen, with the date, the hour, and whether it is a phone or a laptop. Each phone makes up a random number once, so it is counted once. The number says nothing about who you are.",
        "A shortened code made from the network address a rating or a count came from. We keep it only to stop misuse.",
        "With every rating, review and answer you send: the random number of your phone and a few technical details of it (browser type, screen size, language and time zone). We use them only to protect the results from misuse, for example to notice when many reviews come from one phone. They do not say who you are, and the app never reads your location.",
        "The technical record every website keeps for a short time: the network address, time and browser type of each request."],
        p: ["If your browser is set to Do Not Track or sends a Global Privacy Control signal, nothing is counted. A rating you choose to send still carries the random number of your phone, to protect the results from misuse."] },
      { h: "What stays on your phone", p: ["So the app works on weak Wi-Fi and remembers your choices, it keeps a few things on your phone: the program, your text size, ratings that are waiting to be sent, a review you have started, whether the mid-cruise question was already shown to you, whether you already left a review and when you were last reminded to, which cruise you sailed on and when it ends (so that after your cruise the app shows a thank you page and not the next cruise), that you are signed in and to which cruise, whether you added the app to your home screen, and the random number used for counting. Clearing the website data in your browser settings removes all of it."] },
      { h: "When you leave the app", l: [
        "Open in Google Maps and Walk to the ship open Google Maps with the place. From there, Google's own terms and privacy policy apply.",
        "Get an Uber opens Uber with the ship as the destination. Uber's own terms and privacy policy apply there.",
        "Photos on some city pages are loaded from Wikimedia Commons, a public media library. Its servers see your network address when a photo loads, as any website does.",
        "Open Your Health Companion opens our partner's website. Its own privacy policy applies there."] },
      { h: "Who helps us run the app", p: ["Service providers host the app and store the data for us. They act only on our instructions. Data may be stored outside the country you are in, including in the United States."] },
      { h: "How long we keep it", p: ["The guest list, and the record of who answered, are deleted 30 days after the end of your cruise.", "We keep ratings and usage counts only while they help us improve the service on board. You can ask us to delete a comment at any time."] },
      { h: "Your rights", p: [
        "Depending on where you live, you may have the right to ask what data we hold about you, to have it corrected or deleted, to object to its use, and to complain to a data protection authority.",
        "Anonymous ratings and counts carry no name, so we usually cannot tell which ones are yours. If you tell us the day and the wording of a comment, we will find it and delete it.",
        "We use this data because we have a legitimate interest in giving you a good cruise and in keeping the app safe and working."] },
      { h: "For our team", p: ["If you sign in to the team workspace, we keep your name, your work email, a protected form of your password, the time of your last sign in and a record of the changes you make."] }]
  },
  terms: {
    label: "Terms of use", title: ["Terms of", "use"],
    lead: "A few plain rules for using this app. They do not replace any contract or booking conditions that apply to your cruise.",
    parts: [
      { h: "What this app is", p: ["The daily program of your ship: the program, the itinerary, information about each port, your feedback and a partner benefit. It is free for guests on board."] },
      { h: "Times can change", p: ["Times and events can change at short notice. Announcements on board and what the crew tells you always come first. All times are ship time."] },
      { h: "Ashore", p: [
        "City pages are general information, written with care. Opening times, access and conditions ashore can change, so please check locally.",
        "Open in Google Maps opens a service run by Google. The routes and information there are Google's, not ours.",
        "Please take care in traffic, and be back on board by the all aboard time."] },
      { h: "Your feedback", p: [
        "Ratings are read by the ship's team. They carry no name, unless you choose to send your review with one. Please be respectful and leave out other people's private details.",
        "Ratings are not watched around the clock. If you need help now, please speak to any crew member or the front desk."] },
      { h: "Partner services", p: ["Services you open from the app, such as Google Maps or Your Health Companion, belong to their providers and have their own terms."] },
      { h: "Content", p: ["The texts, the design, and the name and logo shown in this app belong to the ship's operator. Photos from the public media library are used under the license named with each photo."] },
      { h: "Weak Wi-Fi", p: ["On a river the connection can be weak. The app keeps the last program it received and works without a connection, so now and then it may not show the very latest change."] },
      { h: "Your cruise comes first", p: ["This app is an information service. It does not change any contract or booking conditions that apply to your cruise. Where the two differ, those apply."] },
      { h: "Contact", p: ["Questions about this app are welcome at the front desk on board."] }]
  },
  disclaimer: {
    label: "Disclaimer", title: ["A short", "disclaimer"],
    lead: "This app is here to help you enjoy your cruise. A few plain words about what it can and cannot do.",
    parts: [
      { h: "Information, not a promise", p: ["The program, the times and the descriptions in this app are given in good faith. They can change at short notice and they can contain mistakes. Announcements on board and what the crew tells you always come first."] },
      { h: "Places ashore", p: [
        "Descriptions, opening times and photos of places are general information. Things ashore change without notice, so please check locally before you rely on them.",
        "A photo can show a place in another season or from another year."] },
      { h: "The weather", p: [
        "The weather shown for a day is a forecast for that port. It is renewed several times a day, and the real weather can still turn out differently. Please take the words on what to wear as a friendly hint.",
        "Data basis: Deutscher Wetterdienst, the national weather service of Germany. The app sums up its hourly values for the day and adds the words on what to wear. Sunrise and sunset are worked out from the calendar."] },
      { h: "Maps and other services", p: ["Open in Google Maps and the partner buttons open services that are run by others. We do not control them and we are not responsible for their content, their routes or whether they are available."] },
      { h: "Your health", p: ["The Health page presents a partner service. Nothing in this app is medical advice. If you feel unwell, please speak to the crew or to a doctor."] },
      { h: "Your safety", p: ["Please look where you walk when you use the app ashore. Safety instructions from the crew always come before anything written here."] },
      { h: "Always available?", p: ["We do our best to keep the app working and up to date. On a river the connection can be weak, so we cannot promise that it is available at every moment or that it always shows the latest change."] },
      { h: "Responsibility", p: [
        "As far as the law allows, the ship's operator is not responsible for loss or inconvenience that comes from relying on this app alone.",
        "Nothing here takes away rights you have by law or under the booking conditions of your cruise."] },
      { h: "Questions", p: ["The front desk on board is glad to help."] }]
  }
};
