/* The privacy notice and the terms of use. Guests open them from the bottom of every page.

   Plain words, short sections. Everything here describes what the app really does: if the app changes, change this file with it.

   WHO and KEEP hold the facts only the company can give. While one of them is empty, the page shows a marked gap in its place
   and the release check fails (tests/browser/legal.py), so a gap can never reach guests by accident.

   Words in {curly brackets} are filled in from WHO and KEEP.
   This text is a draft until the company's legal counsel has read it. */
window.TC_LEGAL = {
  updated: "December 4, 2026",
  who: {
    company: "",     // the legal name of the company behind the app, as it should appear to guests
    address: "",     // its postal address
    email: ""        // where a guest can write with a privacy question
  },
  keep: "",          // one sentence: how long ratings and usage counts are kept, and what happens then
  privacy: {
    label: "Privacy", title: ["Your", "privacy"],
    lead: "This app is your daily program on board. You use it without an account. We do not ask for your name, your stateroom or your location.",
    parts: [
      { h: "Who is responsible", p: ["This app is provided by {company}, {address}.", "Questions about your privacy are welcome at {email}, or at the front desk on board."] },
      { h: "What we do not collect", l: [
        "Your name, stateroom number, email address or phone number.",
        "Your location. The app never asks for it.",
        "Anything for advertising. We show no ads and we do not sell data.",
        "Cookies. The guest app sets none."] },
      { h: "What we do collect", l: [
        "Ratings you choose to send: the stars, the topic, your comment, and the day and port. They carry no name. The ship's team reads them to make your cruise better. If you write personal details into a comment, we will see them.",
        "Counts of how the app is used: which sections, days, events and city pages are opened, taps on the map and partner buttons, the text size, and whether the app was added to a home screen, with the date, the hour, and whether it is a phone or a laptop. Each phone makes up a random number once, so it is counted once. The number says nothing about who you are.",
        "A shortened code made from the network address a rating or a count came from. We keep it only to stop misuse.",
        "The technical record every website keeps for a short time: the network address, time and browser type of each request."],
        p: ["If your browser is set to Do Not Track or sends a Global Privacy Control signal, nothing is counted."] },
      { h: "What stays on your phone", p: ["So the app works on weak Wi-Fi and remembers your choices, it keeps a few things on your phone: the program, your text size, ratings that are waiting to be sent, whether you added the app to your home screen, and the random number used for counting. Clearing the website data in your browser settings removes all of it."] },
      { h: "When you leave the app", l: [
        "Open in Google Maps opens Google Maps with the name of the place. From there, Google's own terms and privacy policy apply.",
        "Photos on some city pages are loaded from Wikimedia Commons, a public media library. Its servers see your network address when a photo loads, as any website does.",
        "Open Your Health Companion opens our partner's website. Its own privacy policy applies there."] },
      { h: "Who helps us run the app", p: ["Service providers host the app and store the data for us. They act only on our instructions. Transcend Cruises is based in the United States, and data may be stored there."] },
      { h: "How long we keep it", p: ["{keep}"] },
      { h: "Your rights", p: [
        "Depending on where you live, you may have the right to ask what data we hold about you, to have it corrected or deleted, to object to its use, and to complain to a data protection authority.",
        "Ratings and counts carry no name, so we usually cannot tell which ones are yours. If you tell us the day and the wording of a comment, we will find it and delete it.",
        "We use this data because we have a legitimate interest in giving you a good cruise and in keeping the app safe and working."] },
      { h: "For our team", p: ["If you sign in to the team workspace, we keep your name, your work email, a protected form of your password, the time of your last sign in and a record of the changes you make."] }]
  },
  terms: {
    label: "Terms of use", title: ["Terms of", "use"],
    lead: "A few plain rules for using this app. They do not replace any contract or booking conditions that apply to your cruise.",
    parts: [
      { h: "What this app is", p: ["The daily program of Transcend Connect: the program, the itinerary, information about each port, your feedback and a partner benefit. It is free for guests of the ship."] },
      { h: "Times can change", p: ["Times and events can change at short notice. Announcements on board and what the crew tells you always come first. All times are ship time."] },
      { h: "Ashore", p: [
        "City pages are general information, written with care. Opening times, access and conditions ashore can change, so please check locally.",
        "Open in Google Maps opens a service run by Google. The routes and information there are Google's, not ours.",
        "Please take care in traffic, and be back on board by the all aboard time."] },
      { h: "Your feedback", p: [
        "Ratings carry no name and are read by the ship's team. Please be respectful and leave out other people's private details.",
        "Ratings are not watched around the clock. If you need help now, please speak to any crew member or the front desk."] },
      { h: "Partner services", p: ["Services you open from the app, such as Google Maps or Your Health Companion, belong to their providers and have their own terms."] },
      { h: "Content", p: ["The texts, the design, and the Transcend name and logo belong to Transcend Cruises. Photos from the public media library are used under the license named with each photo."] },
      { h: "Weak Wi-Fi", p: ["On a river the connection can be weak. The app keeps the last program it received and works without a connection, so now and then it may not show the very latest change."] },
      { h: "Your cruise comes first", p: ["This app is an information service. It does not change any contract or booking conditions that apply to your cruise. Where the two differ, those apply."] },
      { h: "Contact", p: ["{company}, {address}. Write to {email}, or ask at the front desk on board."] }]
  }
};
