#!/usr/bin/env python3
"""Unit tests for scripts/checkpoint/mega_verify.py's bootstrap-support
binomial bound. Pure-python only; no MEGA-CC needed.

    python3 -I -m unittest discover -s scripts/checkpoint -p 'test_mega_verify.py'
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import mega_verify


class BinomialBoundTest(unittest.TestCase):
    def test_midpoint_value_at_1000_replicates(self):
        self.assertAlmostEqual(
            mega_verify.binomial_bound(0.5), 7.357, places=3)

    def test_floor_at_zero_and_one(self):
        self.assertEqual(mega_verify.binomial_bound(0.0), 0.1)
        self.assertEqual(mega_verify.binomial_bound(1.0), 0.1)

    def test_symmetric_in_p_and_one_minus_p(self):
        for p in (0.01, 0.1, 0.3, 0.5, 0.7, 0.9, 0.99):
            self.assertAlmostEqual(
                mega_verify.binomial_bound(p),
                mega_verify.binomial_bound(1.0 - p),
                places=12)

    def test_compare_helper_passes_gap_equal_to_bound(self):
        bound = mega_verify.binomial_bound(0.5)
        within, gap, got_bound, p_hat = mega_verify.compare_support(
            50.0 + bound / 2.0, 50.0 - bound / 2.0)
        self.assertTrue(within)
        self.assertAlmostEqual(gap, bound, places=12)
        self.assertAlmostEqual(got_bound, bound, places=12)
        self.assertAlmostEqual(p_hat, 0.5, places=12)

    def test_compare_helper_fails_gap_just_over_bound(self):
        bound = mega_verify.binomial_bound(0.5) + 0.01
        within, gap, got_bound, p_hat = mega_verify.compare_support(
            50.0 + bound / 2.0, 50.0 - bound / 2.0)
        self.assertFalse(within)
        self.assertAlmostEqual(gap, bound, places=12)
        self.assertAlmostEqual(got_bound, bound - 0.01, places=12)
        self.assertAlmostEqual(p_hat, 0.5, places=12)

    def test_printed_tenth_difference_passes_at_the_floor(self):
        within, gap, bound, _ = mega_verify.compare_support(100.0, 99.9)
        self.assertTrue(within)
        self.assertAlmostEqual(gap, 0.1, places=12)
        self.assertGreaterEqual(bound, 0.1)


if __name__ == "__main__":
    unittest.main()
