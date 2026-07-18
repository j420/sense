# SENSE Engine code review

Flag correctness issues, range or enum violations, direct `AudioParam` writes,
`setInterval` usage, and any write to `current` outside the interpolator.
