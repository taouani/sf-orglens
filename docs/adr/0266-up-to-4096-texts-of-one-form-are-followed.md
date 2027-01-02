# 0266. Up to 4,096 texts of one form are followed

- Status: Accepted
- Date: 2027-01-02
- Decisions: none (found while the second of the six steps of the third round of fewer warnings was measured, which the
  maintainer chose on 2027-01-01, with the choices the author made in building it, which the maintainer can strike)
- Changes: record [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md), the limit of 1,024 texts
  of one form

## Context

Record 0220 follows what the records of a custom metadata type hold in a field as up to 1,024 texts of one form, and up
to 1,024 pairs of texts that are put together. It says that the step from 1,024 records to 1,025 is a large one, since
the first 1,024 are then followed without their conditions. That holds for the whole type, also where the code asks for
the records of one name only: the names that a query of ten of them selects are lost with the names of all others, and
the analysis takes several times as long, since nothing ties a text to its record any more.

A type with more records than that is no rare thing where the settings of many objects are kept in one, and two texts of
one record are one pair for each record, so the limit of pairs is reached with the same number of records. In the
Nonprofit Success Pack, which has far fewer records, the pairs of the field mappings and their object mappings reached
it.

## Decision

1. **A value is followed as up to 4,096 texts of one form** (`MOST_HELD`), four times as many as before. The forms are
   still 16, and the pieces of all texts of a value still 1,048,576, which bounds the memory: a value of 4,096 texts of
   256 pieces each holds as many, and of longer texts fewer are kept.
2. **Of two values that are put together, up to 4,096 texts are made where one of the two is one text** (`mostOf`), as
   where the code puts characters before the name that a record holds, and of two texts that one record ties, up to
   4,096 pairs. Finding those takes 16 times as many steps at most, as before.
3. **Two values of several texts each still go each with each up to 1,024 pairs only** (`MOST_PAIRS`), and by their
   forms beyond that. Most of such pairs are of two records that have nothing to do with each other.
4. **What the texts of one query give is put together by halves** (`eitherOfAll`). It was put together one text after
   another, and told apart each time, so that the time grew with the square of the number of objects.

## Consequences

- The Nonprofit Success Pack gains 114 `probable` references from records of its field mappings. Of these, 109 are of an
  object and a field that one mapping names, and 5 are of a field that the mapping of another object names, as others
  that were there before. A warning names 24 fields fewer.
- A made-up project that puts one query together from the settings of 200 names, 3,300 records in all, is read whole. It
  lost every name of the query before.
- **What stays.** A type of more than 4,096 records that hold different texts in a field is followed as record 0220 says
  of more than 1,024. The other limits of that record are as they were.
