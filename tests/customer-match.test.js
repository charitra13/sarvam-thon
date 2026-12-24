import { describe, expect, test } from "bun:test";
import { matchCustomer } from "../lib/customer-match.js";

// Invented shops and schools: [name, town, as written in Hindi, as somebody might misspell it].
const NAMES = [
  ["Gupta Book Depot", "Rampur Khas", "गुप्ता बुक डिपो", "Gupta Buk Dipo"],
  ["Gupta Book Depot", "Belwa Bazar", "गुप्ता बुक डिपो", "Guptaa Book Depo"],
  ["Gupta Stationers", "Rampur Khas", "गुप्ता स्टेशनर्स", "Gupta Stationars"],
  ["Gupta General Store", "Devgaon", "गुप्ता जनरल स्टोर", "Gupta Genral Stor"],
  ["New Gupta Traders", "Devgaon", "न्यू गुप्ता ट्रेडर्स", "Nyu Gupta Tradars"],
  ["Verma Book Depot", "Rampur Khas", "वर्मा बुक डिपो", "Varma Buk Depo"],
  ["Sharma Book Depot", "Rampur Khas", "शर्मा बुक डिपो", "Sharmaa Book Dipo"],
  ["Sharma Stationery Mart", "Belwa Bazar", "शर्मा स्टेशनरी मार्ट", "Sharma Stationary Mart"],
  ["Shri Ram Store", "Devgaon", "श्री राम स्टोर", "Shree Ram Stores"],
  ["Shri Ram Stationers", "Devgaon", "श्री राम स्टेशनर्स", "Sri Ram Stationars"],
  ["Shri Krishna Pustak Bhandar", "Rampur Khas", "श्री कृष्ण पुस्तक भंडार", "Shree Krishna Pustak Bhandaar"],
  ["Agarwal Paper House", "Belwa Bazar", "अग्रवाल पेपर हाउस", "Aggarwal Paper House"],
  ["Agarwal Traders", "Rampur Khas", "अग्रवाल ट्रेडर्स", "Agrawal Traders"],
  ["Jain Stationers", "Devgaon", "जैन स्टेशनर्स", "Jain Stationery"],
  ["Mishra General Store", "Belwa Bazar", "मिश्रा जनरल स्टोर", "Misra General Store"],
  ["Kamal Stationers", "Rampur Khas", "कमल स्टेशनर्स", "Kamal Stationer"],
  ["Komal Stationers", "Rampur Khas", "कोमल स्टेशनर्स", "Komal Stationers"],
  ["Karan Book Centre", "Devgaon", "करण बुक सेंटर", "Karan Book Center"],
  ["Laxmi Traders", "Belwa Bazar", "लक्ष्मी ट्रेडर्स", "Lakshmi Traders"],
  ["Mahalaxmi Traders", "Belwa Bazar", "महालक्ष्मी ट्रेडर्स", "Maha Lakshmi Traders"],
  ["Balaji Enterprises", "Rampur Khas", "बालाजी एंटरप्राइजेज", "Balaji Enterprise"],
  ["Om Sai Stationers", "Devgaon", "ओम साई स्टेशनर्स", "Om Sai Stationary"],
  ["Student Corner", "Belwa Bazar", "स्टूडेंट कॉर्नर", "Students Corner"],
  ["National Book Agency", "Rampur Khas", "नेशनल बुक एजेंसी", "National Book Agencies"],
  ["Yadav Book Stall", "Devgaon", "यादव बुक स्टॉल", "Yadav Buk Stall"],
  ["Khandelwal & Sons", "Rampur Khas", "खंडेलवाल एंड संस", "Khandelwal and Sons"],
  ["Bansal Brothers", "Belwa Bazar", "बंसल ब्रदर्स", "Bansal Bros"],
  ["S.K. Traders", "Devgaon", "एस के ट्रेडर्स", "SK Traders"],
  ["R.K. Traders", "Devgaon", "आर के ट्रेडर्स", "R K Traders"],
  ["Gyan Deep Public School", "Rampur Khas", "ज्ञान दीप पब्लिक स्कूल", "Gyandeep Public School"],
  ["Saraswati Vidya Mandir", "Rampur Khas", "सरस्वती विद्या मंदिर", "Saraswathi Vidya Mandir"],
  ["Saraswati Shishu Mandir", "Belwa Bazar", "सरस्वती शिशु मंदिर", "Sarasvati Shishu Mandir"],
  ["Adarsh Inter College", "Devgaon", "आदर्श इंटर कॉलेज", "Adarsh Inter Collage"],
  ["Teen Murti Store", "Belwa Bazar", "तीन मूर्ति स्टोर", "Tin Moorti Store"],
  ["Choudhary Kirana Store", "Devgaon", "चौधरी किराना स्टोर", "Chaudhary Kirana Store"],
  ["Pandey Pustak Kendra", "Rampur Khas", "पांडे पुस्तक केंद्र", "Pande Pustak Kendra"],
  ["Sector 14 Book Shop", "Rampur Khas", "सेक्टर चौदह बुक शॉप", "Sector 14 Buk Shop"],
  ["M/s Tiwari Stationers", "Belwa Bazar", "तिवारी स्टेशनर्स", "Tiwari Stationers"],
  ["Prakash Stationery", "Devgaon", "प्रकाश स्टेशनरी", "Parkash Stationery"],
  ["Ambika Book Depot", "Belwa Bazar", "अंबिका बुक डिपो", "Ambika Book Depot"],
];
const customers = NAMES.map(([name, town], i) => ({ id: i + 1, name, phone: "", address: town }));
const pick = (name, list = customers) => {
  const { customer, choices } = matchCustomer(list, name);
  return customer ? customer.name : choices.map((c) => c.name);
};

describe("a name said in full", () => {
  test.each([
    ["Verma Book Depot", "Verma Book Depot"],
    ["वर्मा बुक डिपो", "Verma Book Depot"],
    ["Varma Buk Depo", "Verma Book Depot"],
    ["शर्मा बुक डिपो", "Sharma Book Depot"],
    ["श्री राम स्टोर", "Shri Ram Store"],
    ["श्रीराम स्टेशनर्स", "Shri Ram Stationers"],
    ["पांडे पुस्तक केंद्र", "Pandey Pustak Kendra"],
    ["सेक्टर चौदह बुक शॉप", "Sector 14 Book Shop"],
    ["Sector 14 Book Shop", "Sector 14 Book Shop"],
    ["एस. के. ट्रेडर्स।", "S.K. Traders"],
    ["Khandelwal aur Sons", "Khandelwal & Sons"],
  ])("%s", (said, name) => {
    expect(matchCustomer(customers, said)).toEqual({ customer: customers.find((c) => c.name === name), choices: [] });
  });
});

describe("asks instead of picking", () => {
  test("a word that several names share", () => {
    for (const said of ["Gupta", "गुप्ता"]) {
      const { customer, choices } = matchCustomer(customers, said);
      expect(customer).toBeNull();
      expect(choices.length).toBe(3);
      for (const c of choices) expect(c.name).toContain("Gupta");
    }
  });

  test("the same name in two towns, until the town is said", () => {
    expect(matchCustomer(customers, "गुप्ता बुक डिपो")).toEqual({ customer: null, choices: [customers[0], customers[1]] });
    expect(matchCustomer(customers, "Gupta Book Depot Belwa Bazar")).toEqual({ customer: customers[1], choices: [] });
    expect(matchCustomer(customers, "गुप्ता बुक डिपो देवगांव").customer).toBeNull();
  });

  test.each([
    // Part of a name, even when only one customer has it.
    ["Verma", ["Verma Book Depot"]],
    ["बालाजी", ["Balaji Enterprises"]],
    // The rest of the name says it is somebody else.
    ["Verma Stationers", ["Verma Book Depot"]],
    ["वर्मा जनरल स्टोर", ["Verma Book Depot"]],
    ["Verma Book Depot sau rubber Doms", ["Verma Book Depot"]],
    // One vowel apart, and speech can mishear a vowel.
    ["कमल स्टेशनर्स", ["Kamal Stationers", "Komal Stationers"]],
    ["Kiran Book Centre", ["Karan Book Centre"]],
    // Initials are the whole name here.
    ["एस के", ["S.K. Traders"]],
  ])("%s", (said, names) => {
    expect(matchCustomer(customers, said).customer).toBeNull();
    expect(pick(said)).toEqual(names);
  });

  test("a name inside a longer one", () => {
    const list = [{ id: 1, name: "Gupta" }, { id: 2, name: "Gupta Book Depot" }, { id: 3, name: "Shri Ram Store" }, { id: 4, name: "New Shri Ram Store" }];
    expect(pick("Gupta", list)).toEqual(["Gupta", "Gupta Book Depot"]);
    expect(pick("श्री राम स्टोर", list)).toEqual(["Shri Ram Store", "New Shri Ram Store"]);
    expect(pick("New Shri Ram Store", list)).toBe("New Shri Ram Store");
  });

  test("initials in another order, or said more often, are another shop", () => {
    const list = [{ id: 1, name: "S.K. Traders" }, { id: 2, name: "R. Traders", address: "R. Nagar" }];
    for (const said of ["K.S. Traders", "के एस ट्रेडर्स", "KS Traders"]) expect(matchCustomer(list, said)).toEqual({ customer: null, choices: [list[0]] });
    for (const said of ["R.R. Traders", "आर आर ट्रेडर्स"]) expect(matchCustomer(list, said)).toEqual({ customer: null, choices: [list[1]] });
    expect(matchCustomer([{ id: 3, name: "Ram Ram Store" }], "Ram Store").customer).toBeNull();
    expect(pick("एस के ट्रेडर्स", list)).toBe("S.K. Traders");
    expect(pick("R. Traders R. Nagar", list)).toBe("R. Traders");
  });

  test("two spellings of one name", () => {
    const list = [{ id: 1, name: "Verma Book Depot" }, { id: 2, name: "Varma Book Depot" }];
    for (const said of ["Verma Book Depot", "वर्मा बुक डिपो"]) expect(pick(said, list)).toEqual(expect.arrayContaining(["Verma Book Depot", "Varma Book Depot"]));
  });
});

describe("letters that only look alike", () => {
  const named = (...names) => names.map((name, i) => ({ id: i + 1, name }));

  test("the exact name is picked although a similar one exists", () => {
    for (const [said, ...others] of [["S.K. Traders", "K.S. Traders"], ["Kamla Stationers", "Kamal Stationers"], ["kamal stationers", "Kamla Stationers"], ["S K Traders", "K.S. Traders"]]) {
      const name = { "kamal stationers": "Kamal Stationers", "S K Traders": "S.K. Traders" }[said] ?? said;
      for (const list of [named(name, ...others), named(...others, name)]) expect([said, pick(said, list)]).toEqual([said, name]);
    }
    // Not when the other one sounds the same, or goes on after these words. Two rows with one name still ask.
    expect(pick("Verma Book Depot", named("Verma Book Depot", "Varma Book Depot"))).toEqual(["Verma Book Depot", "Varma Book Depot"]);
    expect(pick("Goyal Brothers", named("Goyal Brothers", "Koyal Brothers"))).toEqual(["Goyal Brothers", "Koyal Brothers"]);
    expect(pick("Gupta", named("Gupta", "Gupta Book Depot"))).toEqual(["Gupta", "Gupta Book Depot"]);
    expect(pick("S.K. Traders", named("S.K. Traders", "S.K. Traders"))).toEqual(["S.K. Traders", "S.K. Traders"]);
  });

  test("मेसर्स is dropped like मैसर्स and M/s", () => {
    for (const said of ["मेसर्स अग्रवाल एंड संस", "मैसर्स अग्रवाल एंड संस"]) expect(pick(said, named("M/s Agrawal & Sons"))).toBe("M/s Agrawal & Sons");
  });

  test("initials said as one word are offered, in either script and either way round", () => {
    const list = named("A.K. Traders", "D.A.V. Public School", "K.S. Traders", "Om Traders");
    for (const [said, name] of [["AK Traders", "A.K. Traders"], ["DAV Public School", "D.A.V. Public School"], ["DAV", "D.A.V. Public School"], ["केएस ट्रेडर्स", "K.S. Traders"]]) {
      expect([said, pick(said, list)]).toEqual([said, [name]]);
    }
    // Written as they sound, so there is nothing to ask.
    expect(pick("डीएवी पब्लिक स्कूल", list)).toBe("D.A.V. Public School");
    expect(pick("एके ट्रेडर्स", list)).toBe("A.K. Traders");
    for (const said of ["A.K. Traders", "ए के ट्रेडर्स"]) expect([said, pick(said, named("AK Traders", "Om Traders"))]).toEqual([said, ["AK Traders"]]);
    // Still two shops, and words that are no initials.
    expect(pick("KA Traders", named("A.K. Traders"))).toEqual([]);
    expect(pick("Om Traders", list)).toBe("Om Traders");
  });

  test("Geta is not Zeta", () => {
    for (const list of [named("Zeta Stationers", "Geeta Stationers"), named("Geeta Stationers", "Zeta Stationers")]) {
      expect(pick("Geta Stationers", list).toSorted()).toEqual(["Geeta Stationers", "Zeta Stationers"]);
      expect(pick("Zeta Stationers", list)).toBe("Zeta Stationers");
      expect(pick("गीता स्टेशनर्स", list)).toBe("Geeta Stationers");
    }
    expect(pick("Geta Stationers", named("Zeta Stationers"))).toEqual(["Zeta Stationers"]);
    // The same letter in both scripts, and z and j, which Hindi often writes alike.
    expect(pick("दुर्गेश ट्रेडर्स", named("Durgesh Traders"))).toBe("Durgesh Traders");
    expect(pick("जेनिथ पेपर हाउस", named("Zenith Paper House"))).toBe("Zenith Paper House");
  });
});

describe("a name misheard by one sound is offered, never filled in", () => {
  const list = ["Gupta Stationers", "Verma Book Depot", "Sharma Book Depot", "Jain Stationers", "Mittal Traders", "Goyal Brothers", "Ram Kirana Store", "P.K. Traders"]
    .map((name, i) => ({ id: i + 1, name }));
  test.each([
    ["गुत्ता स्टेशनर्स", "Gupta Stationers"], ["Gutta Stationers", "Gupta Stationers"], ["गुत्ता", "Gupta Stationers"],
    ["कुप्ता स्टेशनर्स", "Gupta Stationers"], ["गुफ्ता स्टेशनर्स", "Gupta Stationers"],
    ["बर्मा बुक डिपो", "Verma Book Depot"], ["Barma Book Depot", "Verma Book Depot"], ["बर्मा", "Verma Book Depot"],
    ["वर्मा बुथ डिपो", "Verma Book Depot"],
    ["वल्मा बुक डिपो", "Verma Book Depot"],
    ["जेन स्टेशनर्स", "Jain Stationers"], ["जन स्टेशनर्स", "Jain Stationers"], ["Jen Stationers", "Jain Stationers"],
    ["मिट्टल बुक डिपो", "Mittal Traders"], ["मितर ट्रेडर्स", "Mittal Traders"],
    ["कोयल ब्रदर्स", "Goyal Brothers"], ["Koyal Brothers", "Goyal Brothers"], ["गोयर ब्रदर्स", "Goyal Brothers"],
    ["बी के ट्रेडर्स", "P.K. Traders"],
  ])("%s", (said, name) => {
    expect(pick(said, list)).toEqual([name]);
  });

  test("a doubled letter is spelling, not a different sound", () => {
    for (const said of ["मितल ट्रेडर्स", "Mital Traders", "मित्तल ट्रेडर्स"]) expect(pick(said, list)).toBe("Mittal Traders");
  });

  test("asks when the misheard form is a customer too", () => {
    const both = [...list, { id: 20, name: "Koyal Brothers" }, { id: 21, name: "B.K. Traders" }];
    for (const said of ["Goyal Brothers", "कोयल ब्रदर्स"]) expect(pick(said, both).toSorted()).toEqual(["Goyal Brothers", "Koyal Brothers"]);
    expect(pick("पी के ट्रेडर्स", both).toSorted()).toEqual(["B.K. Traders", "P.K. Traders"]);
  });

  test("two short names that only rhyme are not offered", () => {
    expect(pick("Sam Kitab Ghar", list)).toEqual([]);
    expect(pick("Dev Sports", list)).toEqual([]);
  });
});

describe("nothing close", () => {
  test.each(["Dholakia Sports", "ढोलकिया स्पोर्ट्स", "Book Depot", "बुक डिपो", "General Store", "Shri Stationers", "", "।", "&", null, undefined])("%s", (said) => {
    expect(matchCustomer(customers, said)).toEqual({ customer: null, choices: [] });
  });

  test("a shop that is only called by shared words is still found in full", () => {
    expect(pick("जनरल स्टोर", [{ id: 1, name: "General Store" }, { id: 2, name: "Verma Book Depot" }])).toBe("General Store");
  });

  test("a word in another script is never skipped", () => {
    const list = [{ id: 1, name: "General Store", address: "Devgaon" }, { id: 2, name: "&", address: "Devgaon" }];
    expect(pick("ਵਰਮਾ General Store", list)).toEqual([]);
    expect(pick("Devgaon", list)).toEqual([]);
    expect(pick("General Store", [{ id: 1, name: "ਵਰਮਾ General Store" }])).toEqual([]);
  });

  test("no customers yet", () => {
    expect(matchCustomer([], "Verma Book Depot")).toEqual({ customer: null, choices: [] });
  });
});

describe("all forty names", () => {
  const first = (text) => text.split(/\s+/)[0];
  const FULL = {
    "in full, as listed": ([name]) => name,
    "in full, Hindi script": ([, , hindi]) => hindi,
    "in full, rough spelling": ([, , , rough]) => rough,
  };
  const SHORT = {
    "first word": ([name]) => first(name),
    "first word, Hindi script": ([, , hindi]) => first(hindi),
  };
  const measure = (form, listFor = () => customers) => {
    const result = { right: 0, wrong: [], askedWithIt: 0, askedWithout: [] };
    NAMES.forEach((row, i) => {
      const { customer, choices } = matchCustomer(listFor(i), form(row));
      if (customer) customer.id === i + 1 ? result.right += 1 : result.wrong.push([form(row), customer.name]);
      else if (choices.some((c) => c.id === i + 1)) result.askedWithIt += 1;
      else result.askedWithout.push(form(row));
    });
    return result;
  };

  // The four that ask are the two Gupta Book Depots, and Kamal and Komal.
  test.each(Object.entries(FULL))("%s", (_, form) => {
    expect(measure(form)).toEqual({ right: 36, wrong: [], askedWithIt: 4, askedWithout: [] });
  });

  test.each(Object.entries(SHORT))("%s: always asks", (_, form) => {
    expect(measure(form)).toMatchObject({ right: 0, wrong: [] });
  });

  test.each(Object.entries({ ...FULL, ...SHORT }))("%s: never somebody else when the customer is not in the list", (_, form) => {
    expect(measure(form, (i) => customers.filter((c) => c.name !== customers[i].name)).wrong).toEqual([]);
  });
});
